# Cloud Backend Integration Architecture — Personal Voice Studio

**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Project Owner:** Krupakar  
**Lead Architect / Technical Reviewer:** ChatGPT  
**Implementation Engineer:** Google Antigravity  
**Status:** Architecture Audit & Design Only (No Implementation Executed)

---

## 1. Verified Current State (Phase 1 Inspection)

All statements in this section are **verified facts** observed directly in the repository and Vercel deployment reports:

1. **Frontend (Deployed on Vercel Hobby):**
   - Deployed at `https://your-studio-app.vercel.app` (`prj_IddrOLf21QyRfe6OrVxkZOoAsfw4`, Next.js `15.3.2`, Node.js `22.x`).
   - All API calls route through `frontend/src/lib/api.ts` and `frontend/src/context/StudioContext.tsx`.
   - When hosted on `*.vercel.app` without a non-local `NEXT_PUBLIC_API_BASE_URL`, `isBackendConfigured()` returns `false`, `getApiBaseUrl()` returns `""`, and the UI displays **Backend Integration Pending** (`connectionState === "pending_cloud_backend"`) with zero requests to `127.0.0.1:8000` or `localhost:8000`.
   - Local development (`http://localhost:3000` / `http://127.0.0.1:3000`) continues to target `http://127.0.0.1:8000`.

2. **FastAPI Backend (`backend/app/`):**
   - Unauthenticated local API (`CORS` allows `http://localhost:3000` and `http://127.0.0.1:3000` with `allow_credentials=False`).
   - Routers expose `/api/v1/health`, `/api/v1/engine`, `/api/v1/languages`, `/api/v1/profiles/*`, `/api/v1/projects/*`, `/api/v1/scripts/*`, `/api/v1/jobs/*`, and `/api/v1/audio/*`.
   - `AppSettings` (`backend/app/config.py`) binds to `127.0.0.1:8000`, `max_upload_bytes = 100 MB`, `min_ref_duration_s = 2.0`, `max_ref_duration_s = 120.0`, `default_chunk_max_chars = 2000`, `default_pause_ms = 350`.

3. **SQLite Schema & Job Queue (`backend/app/db/migrations/001_initial.sql`):**
   - WAL-mode SQLite (`data/database/studio.db`) with serialized writes via `threading.RLock()`.
   - Tables: `schema_migrations`, `voice_profiles`, `voice_profile_recordings`, `projects`, `scripts`, `generation_jobs`, `generation_segments`, `generated_audio`, `app_settings`.
   - No `user_id` / `owner_id` columns currently exist on any table.

4. **File & Audio Storage (`data/` — currently `3.3 MB` total):**
   - `data/voice_profiles/<profile_id>/{originals,processed}/` (`1.8 MB`)
   - `data/generation_jobs/<job_id>/segments/` (`552 KB`)
   - `data/generated_audio/<job_id>.wav` (`576 KB`)
   - `data/exports/<job_id>.{mp3,srt}` (`260 KB`)
   - `data/logs/backend.log` (`4.0 KB`)

5. **Worker Lifecycle & Voice Engine (`backend/app/services/worker.py`, `voice_engine.py`):**
   - Single `GenerationWorker` daemon thread (`pvs-worker`) using an in-memory `queue.Queue[str]` + `_enqueued_jobs: set[str]` lock.
   - Startup `recover_interrupted_jobs()` resets `running` segments to `pending` and `running` jobs (where `cancel_requested = 0`) to `queued`, then re-enqueues them.
   - `VoiceEngineService` loads `SPRING_F5` (`model_170000_ema.safetensors`) + local `vocos-mel-24khz` once onto CPU with frozen Stage 7F parameters (`cfg_strength=2.0`, `nfe_step=32`, `sway_sampling_coef=-1.0`, `speed=1.0`, `ode_method="euler"`, `use_ema=True`, `24000 Hz`, Mono, `PCM_16`), protected by `_infer_lock = threading.Lock()`.
   - Mac hardware verified: `Intel(R) Core(TM) i7-9750H CPU @ 2.60GHz`, `16 GB` RAM.

---

## 2. Target Architecture: Outbound-Only Mac Worker

**Core Principle:** The Intel Mac **never** opens an inbound port, **never** uses router port forwarding, and **never** exposes FastAPI (`127.0.0.1:8000`) to the internet. All cloud communication from the Mac is **outbound HTTPS** over TLS 1.2/1.3 to Supabase.

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    VERCEL (Hobby Free Tier — Frontend)                  │
│  https://your-studio-app.vercel.app (Next.js App Router)          │
│  - Supabase Auth client (Email/Password sign-in, no public signup)      │
│  - Reads/writes user-scoped metadata via Supabase PostgREST + RLS       │
│  - Uploads ref audio / downloads WAV/MP3/SRT via Signed Storage URLs    │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ HTTPS (User JWT + RLS)
                                ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                  SUPABASE (Free Tier — Control Plane)                   │
│  1. Supabase Auth: Exactly 2 pre-provisioned users (Signup Disabled)    │
│  2. PostgreSQL + RLS: profiles, recordings, projects, scripts, jobs,    │
│     segments, generated_audio, worker_heartbeats                        │
│  3. Private Storage Buckets:                                            │
│     - `voice-references` (private, user-scoped)                         │
│     - `generated-outputs` (private, user-scoped)                        │
└───────────────────────────────▲─────────────────────────────────────────┘
                                │ Outbound-Only HTTPS (Service Role Key)
                                │ Poll / Claim / Heartbeat / Upload
┌───────────────────────────────┴─────────────────────────────────────────┐
│             INTEL MACBOOK PRO (i7-9750H, 16GB RAM — Data Plane)         │
│  - Local FastAPI remains bound to 127.0.0.1:8000 (optional local UI)    │
│  - Cloud Worker Daemon (1 process, 1 inference thread, 1 model load):   │
│    1. Sends periodic heartbeat (`worker_heartbeats`)                    │
│    2. Atomically claims 1 queued job via `claim_next_job()` RPC         │
│    3. Downloads active reference WAV from `voice-references`            │
│    4. Runs frozen Stage 7F SPRING_F5 + Vocos CPU inference sequentially │
│    5. Updates segment/job progress & checks `cancel_requested`          │
│    6. Stitches WAV/MP3/SRT locally -> uploads to `generated-outputs`    │
│    7. Marks job `completed` with `generated_audio` metadata             │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Component Responsibility Matrix

| Responsibility | Vercel (Frontend) | Supabase (Cloud Control Plane) | Intel Mac (Local Worker) |
| --- | --- | --- | --- |
| **User Authentication** | Renders login screen, holds session token | Enforces 2-user Auth, issues JWTs | Never handles user passwords |
| **Profile / Project / Script CRUD** | Direct Supabase client calls (RLS-enforced) | Stores metadata, enforces `owner_id = auth.uid()` | Reads job inputs only after claiming job |
| **Reference Audio Upload** | Requests upload to private bucket (`voice-references`) | Stores file, enforces bucket RLS | Downloads ref audio, normalizes to 24 kHz mono WAV if needed |
| **Job Queueing** | Inserts `generation_jobs` (`status='queued'`) + `generation_segments` | Persists queue state & atomic locks | Polls & claims 1 job at a time |
| **Speech Inference (SPRING_F5 + Vocos)** | **None** (never runs ML) | **None** | **100% local CPU** (1 model instance, serial `_infer_lock`) |
| **Progress & Cancellation** | Subscribes/polls `generation_jobs` & sets `cancel_requested=true` | Stores segment status & `cancel_requested` | Updates progress after each segment; checks `cancel_requested` |
| **Audio Playback & Export** | Plays/downloads via short-lived Signed URLs | Issues time-limited Signed URLs for `generated-outputs` | Stitches WAV/MP3/SRT and uploads finished artifacts |

---

## 4. Job Lifecycle & Coordination Protocol

### 4.1 Atomic Job Claiming & Duplicate Prevention
To guarantee **only one job runs at a time** and **no two worker instances can claim the same job**:
- Implement a PostgreSQL `SECURITY DEFINER` RPC function `claim_next_job(p_worker_id TEXT, p_lease_seconds INT DEFAULT 300)`:
  ```sql
  UPDATE generation_jobs
  SET status = 'running',
      locked_by = p_worker_id,
      lease_expires_at = NOW() + make_interval(secs => p_lease_seconds),
      started_at = COALESCE(started_at, NOW()),
      updated_at = NOW()
  WHERE id = (
    SELECT id FROM generation_jobs
    WHERE status = 'queued' AND cancel_requested = FALSE
    ORDER BY created_at ASC
    FOR UPDATE SKIP LOCKED
    LIMIT 1
  )
  RETURNING *;
  ```
- Combined with a Mac-side `fcntl.flock` PID lockfile (see `MAC_WORKER_AUTOSTART_PLAN.md`), this ensures both **single-worker local execution** and **atomic database-level claiming**.

### 4.2 Heartbeat, Lease Renewal & Crash Recovery
- **Worker Heartbeat:** Every 30 seconds while idle (or after each segment while busy), the Mac worker upserts `worker_heartbeats (worker_id, last_seen_at, engine_ready, current_job_id, host_info)`. The Vercel UI uses this to show whether the Mac worker is **Online / Busy / Offline**.
- **Lease Renewal:** While processing a long segment (CPU inference can take 30–180s+ per segment), a lightweight background heartbeat thread renews `lease_expires_at = NOW() + interval '300 seconds'` every 60 seconds so long segments are never mistaken for a crashed worker.
- **Crash Recovery:** On Mac worker startup (or via a `reclaim_stale_jobs()` check before `claim_next_job()`), any job with `status = 'running'` and `lease_expires_at < NOW()` (and `cancel_requested = FALSE`) has its `running` segments reset to `pending` and job status reset to `queued`, preserving all already-`completed` segments.

### 4.3 Preserving Inference Constraints (Phase 3)
- **Single Model Instance:** `VoiceEngineService` loads `model_170000_ema.safetensors` and `vocos-mel-24khz` **once** at worker startup (`~15–20s`, staying well within 16 GB RAM).
- **Serial Execution:** Multiple scripts/jobs submitted by Krupakar and his brother are accepted into `generation_jobs` with `status = 'queued'` and processed strictly FIFO (`ORDER BY created_at ASC`), one job and one segment at a time.
- **Frozen Stage 7F Config:** `cfg_strength=2.0`, `nfe_step=32`, `sway_sampling_coef=-1.0`, `speed=1.0`, `ode_method="euler"`, `use_ema=True`, `24000 Hz`, Mono, `PCM_16`.

---

## 5. Failure Scenarios & Handling

| Failure Scenario | Behavior | Recovery |
| --- | --- | --- |
| **Mac is asleep or powered off** | Vercel UI shows Worker Offline (`last_seen_at > 90s`). Users can still create scripts, profiles, and queue jobs in Supabase. | When Mac boots/wakes, `launchd` starts worker, which claims queued jobs automatically. |
| **Internet drops mid-job** | Inference continues locally on CPU; segment WAVs are saved to local disk cache. | On reconnect, worker retries Supabase progress/upload calls with exponential backoff. |
| **Mac crashes mid-segment** | Lease expires after 300s (`lease_expires_at < NOW()`). | On restart, `reclaim_stale_jobs()` resets `running` segment to `pending` and re-queues job; completed segments are skipped if WAV exists. |
| **User cancels mid-job** | Frontend sets `cancel_requested = TRUE` on `generation_jobs`. | Worker checks `cancel_requested` before each segment, marks remaining `pending` segments `cancelled`, sets job `cancelled`. |
| **Supabase pauses after 7 days inactivity** | Free-tier project enters paused state. | Owner unpauses in Supabase dashboard (or light scheduled keep-alive); no data is lost. |
