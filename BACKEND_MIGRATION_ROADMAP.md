# Backend Migration Roadmap — Personal Voice Studio

**Goal:** Connect the deployed Vercel frontend (`https://your-studio-app.vercel.app`) to the local Intel Mac inference engine via Supabase (`₹0/month`) without exposing Mac port `8000` or breaking local mode.

---

## Phase-by-Phase Implementation Order

### Step 1: Supabase Project & Auth Setup (Control Plane)
1. Create 1 Supabase Free-tier project.
2. Disable public signups (`Enable signups = OFF`).
3. Pre-provision exactly **2 user accounts**: Krupakar and his brother.
4. Create 2 private Storage buckets: `voice-references` (`public = false`, max upload `50 MB`) and `generated-outputs` (`public = false`).

### Step 2: PostgreSQL Schema, RLS & Atomic Job RPC
1. Translate `backend/app/db/migrations/001_initial.sql` to PostgreSQL, adding `owner_id UUID NOT NULL REFERENCES auth.users(id)` to all user-owned tables (`voice_profiles`, `voice_profile_recordings`, `projects`, `scripts`, `generation_jobs`, `generation_segments`, `generated_audio`).
2. Add job locking/lease columns to `generation_jobs`: `locked_by TEXT`, `lease_expires_at TIMESTAMPTZ`.
3. Add `worker_heartbeats` table (`worker_id PK`, `last_seen_at`, `engine_ready`, `current_job_id`).
4. Enable **Row-Level Security (RLS)** on all tables and Storage buckets (`owner_id = auth.uid()`).
5. Create `claim_next_job(p_worker_id, p_lease_seconds)` and `reclaim_stale_jobs()` PostgreSQL `SECURITY DEFINER` functions.

### Step 3: Mac Cloud Worker Daemon (`backend/app/cloud_worker.py`)
1. Reuse existing `VoiceEngineService` (frozen Stage 7F `SPRING_F5 + Vocos`, CPU-only, 1 model instance) and `stitch_segments_and_export()` (`audio_utils.py`).
2. Implement `fcntl.flock` single-instance lock + outbound HTTPS Supabase client (`supabase` or `httpx` REST/RPC calls).
3. Implement heartbeat loop, lease renewal thread, segment-by-segment progress updates, `cancel_requested` polling, and artifact upload to `generated-outputs` (always MP3 + SRT; WAV when `<= 48 MB`).
4. Keep local FastAPI (`127.0.0.1:8000`) + SQLite completely functional for offline/local studio use.

### Step 4: Frontend Auth & Dual-Mode Adapter (`frontend/`)
1. Add `@supabase/supabase-js` to `frontend/package.json`.
2. Add login gate UI (`/login`) when running in cloud mode (`NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` set) while preserving zero-auth local dev mode when `localhost`/`127.0.0.1` targets `127.0.0.1:8000`.
3. Implement Supabase adapter in `frontend/src/lib/` for:
   - Profiles, projects, scripts, jobs, and segments CRUD via PostgREST (RLS-scoped to logged-in user).
   - Reference audio upload (`<= 50 MB`) to `voice-references/<owner_id>/...`.
   - Audio playback & export via short-lived Signed URLs from `generated-outputs/<owner_id>/...`.
   - Worker status indicator (`Online / Busy / Offline`) from `worker_heartbeats`.
4. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel project settings and redeploy.

### Step 5: `launchd` Auto-Start & End-to-End Acceptance Testing
1. Install `~/Library/LaunchAgents/com.krupakar.pvs-worker.plist` on the Intel Mac.
2. Verify:
   - Krupakar & brother can sign in independently and cannot see each other's profiles/scripts/audio.
   - Public signup is rejected.
   - Multiple queued jobs run strictly one at a time on the Mac CPU.
   - Mid-job crash/reboot recovers cleanly without duplicating segments.
   - MP3/SRT/WAV playback and downloads work from `https://your-studio-app.vercel.app`.

---

## Decisions Requiring Project Owner Approval

Before starting Step 1 of implementation, the Project Owner (Krupakar) should confirm:

1. **Supabase Account & Credentials:** Confirm creating the free-tier Supabase project under Krupakar's account and providing the exact two email addresses for Krupakar and his brother.
2. **50 MB Cloud File Cap Strategy:** Confirm enforcing a `50 MB` max upload size for cloud reference recordings (local FastAPI remains `100 MB`) and uploading **192 kbps MP3 + SRT** for all jobs while uploading **24 kHz WAV** to Supabase only when `<= 48 MB` (to respect Supabase Free's `50 MB` per-object limit and `1 GB` total storage limit).
3. **Intermediate Segment Cloud Storage:** Confirm whether intermediate `seg_XXXX.wav` files should stay local on the Mac (recommended to save `1 GB` Supabase Storage & `5 GB` egress) or be uploaded to Supabase Storage with automatic cleanup after stitching.
4. **Data Migration Choice:** Confirm whether existing local `data/database/studio.db` profiles/scripts/audio should remain local-only or be seeded into Krupakar's Supabase account during Step 2.
5. **Mac Auto-Start & Power Policy:** Confirm using a user `LaunchAgent` (`~/Library/LaunchAgents/`) and keeping the MacBook Pro awake on AC power when remote generation is expected.
