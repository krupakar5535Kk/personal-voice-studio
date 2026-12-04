# Step 4 Final Remaining Corrections Implementation — Personal Voice Studio

**Supabase Project:** `<SUPABASE_PROJECT_REF>`  
**Scope:** Final narrowly scoped correction pass for Step 4 lifecycle, raw path validation, remote object verification, and database concurrency.

---

## 1. Files & Migrations Changed

| Artifact | Function / Object | Change Implemented |
| --- | --- | --- |
| [voice_engine.py](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/backend/app/services/voice_engine.py) | `VoiceEngineService.synthesize_segment()`, `close()` | Moved `_closing` / `ready` / model readiness checks **inside** `with self._infer_lock:` -> `with self._lifecycle_lock:`, making synthesis admission atomic with shutdown state. `close()` sets `_closing = True` under `_lifecycle_lock`, joins `_init_thread`, acquires `_infer_lock` with `timeout_s`, sets `ready = False`, and releases `pvs_engine.lock` only when neither init nor synthesis is active. |
| [supabase_client.py](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/backend/app/services/supabase_client.py) | `validate_owner_storage_path()`, `upload_storage_object()` | Validates raw `object_path` **before** normalization (`<= 512` chars, no leading/trailing whitespace, no control chars, no `//`, no leading/trailing `/`, no `.` or `..` segments, no `\`, `://`, `?`, `#`, no percent-encoded `%2e`/`%2f`/`%5c`/`%00`/`%3f`/`%23`, exact `<owner_id>` first segment). `upload_storage_object()` requires non-null `bucket_id == bucket`, `name == validated_path`, and `size == size_bytes` from `GET /storage/v1/object/info/...`. |
| [202611280008_harden_paths_and_profile_concurrency.sql](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/supabase/migrations/202611280008_harden_paths_and_profile_concurrency.sql) | `is_valid_owner_storage_path()`, `validate_recording_ownership_and_paths()`, `chk_recording_*_path_owner_prefix` | Added `SELECT ... FOR SHARE` on parent `voice_profiles` row in `validate_recording_ownership_and_paths()` to serialize concurrent profile `owner_id` updates and recording inserts under `READ COMMITTED`; aligned DB `CHECK` constraints and trigger with Python raw path rules (`<= 512`, no `//`, no trailing `/`, no `.`/`..` segments, no `%2e`/`%2f`/`%5c`/`%00`/`%3f`/`%23`, no control chars). |
