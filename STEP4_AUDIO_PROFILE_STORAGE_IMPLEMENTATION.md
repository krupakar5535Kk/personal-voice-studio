# Step 4 Audio & Profile Storage Implementation — Personal Voice Studio

**Supabase Project:** `<SUPABASE_PROJECT_REF>`  
**Scope:** Step 4 only — reference recording ownership enforcement, DB-level storage path constraints, upload integrity verification, shared inference engine lock, and graceful shutdown.

---

## 1. Source Changes

| File | Purpose |
| --- | --- |
| [engine_lock.py](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/backend/app/services/engine_lock.py) | New `SharedEngineLock` (`fcntl.flock` on `data/logs/pvs_engine.lock`) shared by both local FastAPI and the cloud worker. |
| [voice_engine.py](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/backend/app/services/voice_engine.py) | Acquires `SharedEngineLock` before loading `SPRING_F5 + Vocos` onto CPU; refuses duplicate model load (`status = "locked_by_other_worker"`) if held; releases on init failure or `close()`. |
| [main.py](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/backend/app/main.py) | Calls `engine.close()` in FastAPI `lifespan` `finally:` block so `pvs_engine.lock` releases cleanly on shutdown. |
| [supabase_client.py](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/backend/app/services/supabase_client.py) | Adds `validate_owner_storage_path()`, bucket allowlist (`voice-references`, `generated-outputs`), and exact remote byte-size + bucket/path verification in `upload_storage_object()` via `GET /storage/v1/object/info/...`. |
| [cloud_worker.py](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/backend/app/cloud_worker.py) | Adds `validate_reference_recording_access()` and `_prepare_reference_wav(recording, job)` validating `owner_id`, `profile_id`, `recording_id`, `validation_status`, bucket, and `<owner_id>/` prefix; releases `engine.close()` and `SingleWorkerLock` on `SIGTERM`/shutdown. |

---

## 2. Database Migration

- [202611280006_harden_reference_recording_paths.sql](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/supabase/migrations/202611280006_harden_reference_recording_paths.sql):
  - Installs `trg_validate_recording_ownership_and_paths` (`BEFORE INSERT OR UPDATE ON public.voice_profile_recordings`) verifying parent `voice_profiles.owner_id = NEW.owner_id` and `<owner_id>/` prefix without `..`, `\`, or `://`.
  - Adds `CHECK` constraints `chk_recording_original_path_owner_prefix` and `chk_recording_processed_path_owner_prefix`.

---

## 3. Preserved Constraints

- Frozen Stage 7F `SPRING_F5 + Vocos` settings, checkpoints, CPU-only inference, `45 MB` cloud upload limit, local oversized WAV retention, Vercel frontend, and `LaunchAgent` (Step 6) remain untouched.
