# Step 4 Audio & Profile Storage Test Report — Personal Voice Studio

**Execution Run:** `task-2027` (`.venv/bin/python` against live `<SUPABASE_PROJECT_REF>` + local `pytest`)

---

## 1. Step 4 Security, Integrity & Lock Tests (`ALL_STEP4_TESTS_PASSED`)

| Test Case | Result | Observed Evidence |
| --- | --- | --- |
| **DB recording ownership & path constraints (`202611280006`)** | **PASS** | User A rejected (`>= 400`) when inserting `storage_original_path` pointing to User B's `<uid_b>/...`, `..` traversal, or User B's `profile_id`; legitimate `<uid_a>/...` insert succeeded (`201`). |
| **Worker `_prepare_reference_wav` negative tests** | **PASS** | Rejected `owner_id` mismatch, `profile_id` mismatch, `..` traversal, `/etc/passwd` absolute path, wrong owner prefix, and wrong bucket (`generated-outputs`). |
| **Upload integrity verification (`upload_storage_object`)** | **PASS** | Live upload to `generated-outputs` verified `HTTP 200` + exact byte-size match (`49` bytes); simulated `size=1` mismatch and simulated `404` missing object both raised `SupabaseWorkerError`. |
| **Shared engine lock (`pvs_engine.lock`)** | **PASS** | Verified both directions (`locked_by_other_worker` refused duplicate model load), `SIGKILL` kernel lock release & recovery, and normal re-acquisition after release. |

---

## 2. Regression Suites (`task-2027`)

- **Local FastAPI & Core Backend (`pytest backend/tests/`):** **PASS** (`10 passed` in `4.96s`).
- **Step 2 Cloud Job Coordination (`test_step2_cloud_jobs.py`):** **PASS** (`10/10` `ALL_TESTS_PASSED`).

All temporary test rows and storage objects were cleaned up automatically.
