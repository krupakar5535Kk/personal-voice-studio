# Personal Voice Studio — Cloud Migration Impact Audit

**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Date:** November 28, 2026  

---

## 1. Component-by-Component Migration Audit

| Component | Current Stage 10 State | Cloud Migration Impact | Finding |
|---|---|---|---|
| **Database (`backend/app/db/`)** | SQLite (`data/database/studio.db`) with `sqlite3`, `PRAGMA foreign_keys = ON`, `WAL`, `threading.RLock()` (`connection.py`, `migrator.py`, `001_initial.sql`). | Replace/abstract `sqlite3` with PostgreSQL driver (`psycopg` v3), convert `?` placeholders to `%s`, `INTEGER` booleans (`0/1`) to `BOOLEAN` (`OR` keep compatible), add `users` / `user_id` ownership columns + RLS policies. | **RISK (Schema + SQL refactor required)** |
| **Authentication & Multi-User Isolation** | No login/auth; single local operator; `voice_profiles` has `owner_label` text only, no `user_id`. | Add Supabase JWT verification (`JWKS` / `JWT secret`) on FastAPI & Next.js middleware. Enforce `user_id = auth.uid()` on `voice_profiles`, `voice_profile_recordings`, `projects`, `scripts`, `generation_jobs`, `generation_segments`, `generated_audio`. Disable public signups in Supabase Auth. | **FAIL (Currently unauthenticated — mandatory before remote access)** |
| **Reference Upload (`routers/profiles.py`)** | `max_upload_bytes = 100 MB`, writes directly to `data/voice_profiles/{id}/`, runs `ffprobe`/`ffmpeg` synchronously. | Lower max upload to `50 MB` if using Supabase Storage Free Tier; support async Mac-side preparation (`pending_validation -> valid`) or direct `tailscale serve` upload. | **RISK (`100 MB -> 50 MB` mismatch on Supabase Free)** |
| **Audio Storage & Exports (`routers/audio.py`)** | Streams `FileResponse` from local `data/` (`generated_audio_dir`, `exports_dir`, `generation_jobs_dir`). | In Outbound-Worker architecture: store segments/MP3 in Supabase Private Storage and return short-lived signed URLs (`create_signed_url`) instead of local `FileResponse`. **Watch `50 MB` single-file limit for long WAVs!** In Tailscale architecture: keep `FileResponse` on Mac SSD with JWT authorization check. | **RISK (`>50 MB` WAVs on Supabase Storage)** |
| **Background Worker (`services/worker.py`)** | In-memory `queue.Queue` fed by `POST /api/v1/jobs` + startup `recover_interrupted_jobs()`. | If `POST /api/v1/jobs` is created via Vercel/Supabase instead of directly hitting FastAPI, the Mac worker **cannot rely solely on in-memory `queue.Queue`** — it must poll/listen (`LISTEN/NOTIFY` or `2–5s` `SELECT ... WHERE status = 'queued' FOR UPDATE SKIP LOCKED`) against PostgreSQL! Keep single serial worker (`1` model copy). | **RISK (In-memory queue alone misses cloud-created jobs)** |
| **Voice Engine (`services/voice_engine.py`)** | Frozen Stage 7F `SPRING_F5 + Vocos` (`6.3 GB` checkpoints, CPU-only, shims + Whisper guard). | **Zero changes** to inference logic, shims, or frozen Stage 7F settings. Stays 100% on the Intel MacBook Pro. | **PASS** |
| **Frontend API Client (`frontend/src/lib/api.ts`)** | Calls `NEXT_PUBLIC_API_BASE_URL` (`http://127.0.0.1:8000`) directly with no `Authorization` header. | Add Supabase Auth login screen (`/login`), session guard, `Authorization: Bearer <access_token>` header on all backend calls, and split CRUD/signed-URL calls cleanly if using Supabase Direct/Vercel routes. | **RISK (Must add Auth UI & Bearer token)** |
| **Frontend Build (`frontend/next.config.ts`)** | Next.js `15.5.29` App Router, strict TS, clean static build (`11/11` routes). | Builds cleanly on Vercel Hobby; requires `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and backend/tunnel origin env vars. | **PASS** |
| **Launcher (`start_studio.sh`)** | Launches both local Uvicorn + Next.js on `127.0.0.1`. | In cloud mode, Vercel hosts Next.js (`*.vercel.app`); the Mac runs a headless backend/worker service (`launchd` or `start_mac_worker.sh`) + optional `tailscale serve`. | **PASS (Split cleanly)** |

---

## 2. Preserving All Existing Data During SQLite $\to$ PostgreSQL Migration

Existing Stage 10 data in `data/database/studio.db` (`Krupakar Voice`, `english_ref_7e.wav`, `telugu_ref_7e.wav`, `Krupakar Stage 10 Acceptance`, 3 scripts, and 3 completed jobs `job_cd5762ceebfc4739`, `job_60b41bccb3c94625`, `job_4c6ff17221194e97`) can be migrated without data loss:
1. Create Krupakar and Brother accounts in Supabase Auth (`auth.users`) to obtain their immutable UUIDs (`krupakar_uid`, `brother_uid`).
2. Run DDL migration (`001_postgres_rls.sql`) creating all 9 tables + `user_id UUID NOT NULL REFERENCES auth.users(id)` on user-owned tables.
3. Execute a one-time idempotent Python export/import script reading `data/database/studio.db`, assigning `user_id = krupakar_uid` to Krupakar's existing rows, and preserving exact primary keys (`vp_*`, `rec_*`, `prj_*`, `scr_*`, `job_*`, `seg_*`, `aud_*`) and ISO timestamps.
4. *(Per Section 4 & 9: Do NOT migrate or upload actual private recordings during this audit.)*
