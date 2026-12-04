# Mac Outbound Worker Implementation — Personal Voice Studio (Step 3)

**Supabase Project:** `<SUPABASE_PROJECT_REF>` (`https://your-project-ref.supabase.co`)  
**Scope:** Step 3 only — outbound-only Mac worker using frozen Stage 7F `SPRING_F5 + Vocos` CPU inference.

---

## 1. Architecture & File Changes

Two new modules were added without modifying FastAPI (`backend/app/main.py`), SQLite (`data/database/studio.db`), `VoiceEngineService` (`backend/app/services/voice_engine.py`), `frontend/`, or `src/SPRING_F5/`:

1. [supabase_client.py](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/backend/app/services/supabase_client.py):
   - Reads `pvs-supabase-service-role-key` from macOS Keychain (`security find-generic-password`).
   - Enforces project identity (`validate_project_url` allows only `https://your-project-ref.supabase.co`) and verifies credential validity (`GET /rest/v1/app_settings?key=eq.frozen_engine_config&select=key`).
   - Implements outbound HTTPS PostgREST/RPC/Storage calls via `httpx.Client(timeout=30.0)` with retry on transient `httpx.TransportError` and `502`/`503`/`504`.
2. [cloud_worker.py](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/backend/app/cloud_worker.py):
   - `SingleWorkerLock`: OS-level non-blocking exclusive `fcntl.flock` on `data/logs/cloud_worker.lock`.
   - `CloudInferenceWorker`: Initializes `VoiceEngineService` **once** on CPU (Stage 7F frozen config: `CFG 2.0`, `NFE 32`, `Sway -1.0`, `Speed 1.0`, `Euler`, `EMA`, `24 kHz` Mono `PCM_16`, Whisper disabled), sends `worker_heartbeats`, polls `claim_next_job`, renews leases every 60s (`300s` lease), checks `cancel_requested`, synthesizes segments sequentially, stitches WAV/MP3/SRT via `stitch_segments_and_export()`, uploads to `generated-outputs`, and calls `complete_cloud_job`.

---

## 2. RPC & Storage Workflow

1. `POST /rest/v1/worker_heartbeats?on_conflict=worker_id`
2. `POST /rest/v1/rpc/claim_next_job`
3. `POST /rest/v1/rpc/start_claimed_job`
4. `GET /storage/v1/object/voice-references/<path>` (converts to 24 kHz mono WAV if needed; cached in `data/cloud_cache/references/`)
5. Per segment: `renew_job_lease` -> `update_segment_progress('running')` -> `VoiceEngineService.synthesize_segment()` -> `update_segment_progress('completed'|'failed')`
6. Stitch WAV (`24 kHz` PCM16), MP3 (`192 kbps`), and SRT locally in `data/cloud_cache/jobs/<job_id>/outputs/`.
7. Upload & verify (`POST` + `GET /storage/v1/object/info/...`):
   - Always uploads `.mp3` and `.srt` (`<= 45 MB`).
   - Uploads `.wav` **only if `<= 45 MB`** (`47,185,920` bytes); larger WAVs remain local on the Mac.
8. `POST /rest/v1/rpc/complete_cloud_job` (only after all required uploads + verification succeed).

---

## 3. Unresolved Limitations (Expected Before Steps 4–6)

- **LaunchAgent auto-start** (`Step 6`), **frontend cloud auth/job UI** (`Step 5`), and **profile/reference migration** (`Step 4`) are intentionally not implemented yet.
- Mac must be awake with outbound HTTPS access for the worker to poll and process jobs.
