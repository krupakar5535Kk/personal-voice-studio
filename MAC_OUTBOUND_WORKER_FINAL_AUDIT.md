# Mac Outbound Worker Final Security & Architecture Audit (Step 3)

**Reviewed Files:**
- `backend/app/cloud_worker.py`
- `backend/app/services/supabase_client.py`
- `MAC_OUTBOUND_WORKER_IMPLEMENTATION.md`
- `MAC_OUTBOUND_WORKER_TEST_REPORT.md`
- `MAC_WORKER_SECURITY_REPORT.md`

**Audit Mode:** Strictly read-only. No source code, database objects, or model settings were modified.

---

## Audit 1 — Credential Protection — **PASS**

- **Keychain Retrieval (`supabase_client.py:21-35`):** `read_keychain_service_role_key()` invokes `security find-generic-password -s pvs-supabase-service-role-key -w` with `capture_output=True`; never prints, logs, or writes the secret.
- **Project Identity Validation (`supabase_client.py:38-46, 109-115`):** `validate_project_url()` pins `https://your-project-ref.supabase.co` and `verify_connection()` checks `HTTP 200` on `/rest/v1/app_settings` before engine startup.
- **Network Error & Log Hygiene (`supabase_client.py:94-106`, `cloud_worker.py:72-73`):** `httpx`/`httpcore` loggers are set to `WARNING`; transport errors log only `type(exc).__name__` and never expose `apikey` or `Authorization` headers.
- **Frontend / Git Isolation:** No service-role key exists in `frontend/`, `.env*`, Git, or Vercel env vars (verified in Step 1/Step 2).

---

## Audit 2 — Job Ownership & Storage Isolation — **CONDITIONAL PASS (1 Medium Finding)**

- **Verified:**
  - `complete_cloud_job` and upload paths (`cloud_worker.py:246-256`) construct `generated-outputs` paths strictly from authoritative `job["owner_id"]` and `job["id"]` (`<owner_id>/<job_id>/<job_id>.{mp3,srt,wav}`).
  - `submit_cloud_job` enforces `owner_id = auth.uid()` and `profile_id = p_profile_id` at job submission time.
- **Finding (Medium — Confused-Deputy Risk in `_prepare_reference_wav`):**
  - `voice_profile_recordings` currently allows an `authenticated` user to insert/update their own recording row (`voice_profile_recordings_owner_all`) without checking that `storage_original_path` / `storage_processed_path` starts with `<owner_id>/` and contains no `..` traversal.
  - Because `cloud_worker.py:107-125` (`_prepare_reference_wav`) downloads using `service_role` (which bypasses Storage RLS) without asserting `recording["owner_id"] == job["owner_id"]` and `path.startswith(f"{owner_id}/")`, a malicious or buggy authenticated client could point its own `voice_profile_recordings` row at the other user's `voice-references/<other_uid>/...` path.
  - **Recommended Fix (for Step 4):** Validate `recording["owner_id"] == job["owner_id"]`, `recording["profile_id"] == job["profile_id"]`, and strict `f"{owner_id}/"` prefix (no `..`) in both `cloud_worker.py` and a PostgreSQL `CHECK`/trigger on `voice_profile_recordings`.

---

## Audit 3 — Audio Integrity — **PASS (1 Minor Note)**

- **Verified (`supabase_client.py:252-292`, `cloud_worker.py:246-282`):**
  - Checks file existence, non-zero size, and `<= 45 MB` (`47,185,920` bytes) before upload.
  - Uploads `.mp3` (`192 kbps`) and `.srt` first, uploads `.wav` only when `<= 45 MB` (larger WAVs stay local on the Mac), and verifies each uploaded object via `GET /storage/v1/object/info/...` before calling `complete_cloud_job`.
  - `complete_cloud_job` is idempotent (`ON CONFLICT (job_id) DO NOTHING`) and was verified never to run on failed uploads (`test_step3_cloud_worker.py`).
- **Minor Note (Untested / Enhancement):** `GET /storage/v1/object/info/...` checks `HTTP 200`, though it does not compare the remote object's reported byte size against local `size_bytes`.

---

## Audit 4 — Worker & Local Application Coexistence — **FAIL / KNOWN RISK (Unchanged Local Studio Constraint)**

- **Verified:**
  - Two `cloud_worker` processes **cannot** run simultaneously (`SingleWorkerLock` via `fcntl.flock` on `data/logs/cloud_worker.lock`, verified with 2 live processes in `task-1981`).
  - Existing local SQLite (`data/database/studio.db`) and `backend/tests/` (`10 passed`) remain completely independent and unaffected.
- **Finding (Important Coexistence Risk):**
  - Because Step 3 strictly prohibited modifying `backend/app/main.py` or `GenerationWorker` (`worker.py`), the local FastAPI server (`127.0.0.1:8000`) does **not** acquire `cloud_worker.lock` (or a shared `engine.lock`).
  - If the Project Owner runs the local FastAPI server (`uvicorn backend.app.main:app` / `start_studio.sh`) **simultaneously** with `python -m backend.app.cloud_worker`, **both processes will load separate copies of `SPRING_F5 + Vocos` into the 16 GB RAM** and compete for CPU.
  - **Recommended Fix (before Step 6 LaunchAgent):** Add a shared `data/logs/pvs_engine.lock` check (or document/enforce mutual exclusion between `start_studio.sh` and the LaunchAgent cloud worker).

---

## Audit 5 — Failure Recovery — **PASS (1 Minor Note)**

- **Mac Network Disconnection / Supabase Outage:** Retries 3 times on `httpx.TransportError` / `502`/`503`/`504`, catches poll errors in `run_forever()`, and recovers via `300s` lease expiration (`reclaim_stale_jobs()`).
- **Expired Worker Lease & Stale Worker:** Verified in Step 2/3 that stale worker cannot renew, update progress, fail, or complete after reclaim.
- **Failed Upload / Shutdown During Upload:** `complete_cloud_job` is never called; `x-upsert: true` safely overwrites on retry.
- **Cancellation During Generation:** Checked before each segment (`renew_job_lease` -> `mark_job_cancelled()`).
- **Minor Note (`SIGTERM` Mid-Job):** `cloud_worker.py:161-167` exits the loop cleanly between segments on `stop_event` without explicitly releasing the job back to `queued`; the job recovers automatically once its `300s` lease expires (safe, ~5 min delay).

---

## Summary PASS / FAIL Table

| Audit | Result | Key Finding |
| --- | --- | --- |
| **1. Credential Protection** | **PASS** | Keychain-only, pinned URL, zero secrets in logs/frontend/Git. |
| **2. Job Ownership & Storage Isolation** | **CONDITIONAL PASS** | Needs `storage_*_path` `<owner_id>/` prefix validation in Step 4 to prevent confused-deputy cross-user read. |
| **3. Audio Integrity** | **PASS** | Pre-completion upload + `object/info` check, 45 MB WAV cap, idempotent completion. |
| **4. Worker & Local App Coexistence** | **FAIL (Known Risk)** | `cloud_worker` locks against itself, but unmodified local FastAPI (`main.py`) does not share a lock on 16 GB RAM. |
| **5. Failure Recovery** | **PASS** | Retries, lease expiry reclaim, upload failure guard, and cancellation all verified. |
