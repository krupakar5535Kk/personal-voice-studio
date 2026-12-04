# Phase 4 — Stage 2 Worker Reliability Report

**Date:** 2026-12-01  
**Components Audited & Hardened:** `com.pvs.cloud-worker.plist`, `backend/app/cloud_worker.py`, `backend/app/services/supabase_client.py`, `frontend/src/lib/supabaseCloud.ts`, `frontend/src/lib/connection.ts`, `frontend/src/components/AppShell.tsx`, `frontend/src/app/settings/page.tsx`.

---

## 1. Reliability Architecture

1. **LaunchAgent Lifecycle ([com.pvs.cloud-worker.plist](file://<HOME_DIR>/Library/LaunchAgents/com.pvs.cloud-worker.plist)):**
   - `RunAtLoad = true`, `KeepAlive = { SuccessfulExit = false }`, `ThrottleInterval = 15` (prevents aggressive restart loops).
   - Verified `kill -9` crash recovery: `PID 4917` -> auto-respawned `PID 4931` with fresh `engine_ready: true` heartbeat.
   - Verified duplicate prevention: second `cloud_worker --once` exited with code `2` (`SingleWorkerLock`).
2. **Heartbeat & Connection Pool Recovery ([supabase_client.py](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/backend/app/services/supabase_client.py), [cloud_worker.py](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/backend/app/cloud_worker.py)):**
   - `_reset_client()` replaces stale `httpx.Client` sockets on `httpx.TransportError` with bounded exponential backoff (`0.5s`, `1.0s`, `2.0s`).
   - Worker emits `"initializing"` heartbeats every `10s` before/during `engine.initialize()`, `"ready"`/`"processing"` heartbeats every `15s` during inference, and `"stopped"` on graceful `SIGTERM`/`SIGINT`.
3. **Website 6-State Classification:**
   - `ready` (`<= 45s`, idle), `processing` (`<= 45s`, `current_job_id != null`), `loading_model` (`<= 45s`, `initializing`), `reconnecting` (`45–120s` grace), `offline` (`> 120s` or `stopped`), `error` (`status="error"`), with `Worker Last Seen` timestamp.
4. **macOS Power & Sleep (`pmset -g custom`):**
   - Observed `sleep 1` and `networkoversleep 0` on both `Battery Power` and `AC Power`. For unattended charger availability, `sudo pmset -c sleep 0 networkoversleep 1` keeps the Mac awake on AC power while preserving battery sleep. When asleep, shut down, or offline, remote inference pauses and the UI transitions accurately to `Offline`.
