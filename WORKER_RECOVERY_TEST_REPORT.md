# Worker Recovery Test Report (Phase 3B)

**Date:** 2026-12-01  
**Active Production Jobs During Tests:** `[]` (none interrupted)

---

## 1. Test Results Matrix

| Test | Procedure | Observed Evidence | Result |
| :--- | :--- | :--- | :---: |
| **1. Initializing Heartbeat & Normal Startup** | `launchctl bootstrap` `com.pvs.cloud-worker`, query `worker_heartbeats` at +6s and +30s | `PID 4917`: `INIT_HB` at `12:40:34 UTC` showed `engine_ready: false, status: "initializing"`; `READY_HB` at `12:41:02 UTC` showed `engine_ready: true`. | **PASS** |
| **2. Unexpected Termination (`kill -9`) & Auto-Restart** | `kill -9 4917`, wait 20s (`ThrottleInterval=15`), query `launchctl` + `worker_heartbeats` at +45s | LaunchAgent automatically spawned `PID 4931`; `RECOVERED_HB` at `12:41:50 UTC` showed `macs-MacBook-Pro.local-4931`, `engine_ready: true, current_job_id: null`. | **PASS** |
| **3. Duplicate Worker & Inference Prevention** | Run `.venv/bin/python -m backend.app.cloud_worker --once` while LaunchAgent active | Exited with `DUP_EXIT=2` (`Another cloud worker instance holds .../cloud_worker.lock; exiting.`); `lsof` confirmed only `PID 4931` holds `cloud_worker.lock` & `pvs_engine.lock`. | **PASS** |
| **4. Temporary Network Failure & Pool Recovery** | Simulate 2 consecutive `httpx.ConnectError`s in `SupabaseWorkerClient._request()` | Logged retry `attempt 1/3` and `attempt 2/3`, reset `httpx.Client` (`c._client is not orig_client`), and succeeded (`200`) on attempt 3 (`POOL_RESET_BACKOFF_PASS`). | **PASS** |
| **5. Long-Running Inference Heartbeat** | Verified during `job_279085dcc1a9` (`PID 1017`) with 15s heartbeat loop | `worker_heartbeats` updated every ~15s (`11:29:07`, `11:29:38`, `11:30:54`, `11:35:14`, `11:39:33`, `11:42:52 UTC`) with `current_job_id="job_279085dcc1a9"`. | **PASS** |
| **6. Backend & Frontend Unit/Build Suites** | `pytest backend/tests/ -q`, `npm run typecheck`, `npm run test`, `npm run build` | Backend `10 passed`; Frontend `tsc` 0 errors, `12/12` tests passed (including all 6 worker states), `next build` `13/13` routes succeeded. | **PASS** |
