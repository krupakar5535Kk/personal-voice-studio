# Mac Outbound Worker Test Report — Personal Voice Studio (Step 3)

**Test Suite:** `scratch/test_step3_cloud_worker.py` (live against `<SUPABASE_PROJECT_REF>`) + `.venv/bin/pytest backend/tests/`

---

## 1. Live Test Results

| # | Requirement | Result | Observed Evidence |
| --- | --- | --- | --- |
| **1** | Worker authenticates via Keychain | **PASS** | `read_keychain_service_role_key()` + `verify_connection()` succeeded (`HTTP 200` on `<SUPABASE_PROJECT_REF>`). |
| **2 & 3** | Worker claims 1 job & cannot claim another while processing | **PASS** | `claim_next_job` claimed `job_s3_real_566024e5`; Step 2 concurrency test verified global single-job lock. |
| **4** | Two worker processes cannot run simultaneously | **PASS** | Spawned 2 `.venv/bin/python` processes; second process exited with code `2` on `SingleWorkerLock` (`fcntl.flock`). |
| **5 & 6** | Lease renewal & expired lease recovery | **PASS** | Verified in `cloud_worker.py` lease loop (`renew_job_lease`) and Step 2 live `reclaim_stale_jobs` test. |
| **7** | Cancellation respected | **PASS** | `cancel_cloud_job` during claimed state caused `CloudInferenceWorker.process_job()` to mark `job_s3_can_566024e5` as `cancelled` without synthesizing. |
| **8** | Network interruption handled safely | **PASS** | `httpx.TransportError` retried cleanly and raised `SupabaseWorkerError` without leaking secrets. |
| **9** | Failed output upload never completes job | **PASS** | Simulated upload failure on `job_s3_fail_566024e5` transitioned job to `failed` with `0` rows in `generated_audio`. |
| **10** | Real `SPRING_F5 + Vocos` synthesis & upload | **PASS** | `python -m backend.app.cloud_worker --once` processed `job_s3_real_566024e5` using Krupakar's English reference (`english_ref_7e.wav`), producing `2.229s` audio (`46,124` B MP3, `107,052` B WAV), uploaded & verified in `generated-outputs`, marked `completed`. |
| **11** | Credentials never appear in logs | **PASS** | Verified `service_role` key and `sb_secret_` absent from `data/logs/cloud_worker.log`. |
| **12** | Existing local Studio tests pass | **PASS** | `.venv/bin/pytest backend/tests/` passed (`10 passed` in `4.30s`). |
