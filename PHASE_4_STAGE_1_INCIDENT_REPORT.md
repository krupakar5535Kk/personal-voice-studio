# Phase 4 — Stage 1 Incident Report

**Date:** 2026-12-01  
**Production URL:** `https://your-studio-app.vercel.app`  
**Incident Symptoms:** `"Voice Engine Unavailable: Mac worker heartbeat is briefly delayed; attempting automatic reconnection."` and HTTP `503` warnings on `/generate`.

---

## 1. Root Cause Analysis

1. **HTTP `503` Warning on `/generate` (`frontend/src/app/generate/page.tsx:451, 538`):**
   - `generate/page.tsx` used `const engineBlocked = !backendReachable || !engine?.ready;` (designed for local FastAPI mode) even in **Supabase Cloud mode**, displaying a warning that submitting new jobs would return HTTP `503` whenever `engine?.ready` was `false` (`reconnecting`, `initializing`, or `offline`), even though Supabase Cloud queues jobs persistently via `submit_cloud_job`.
2. **Delayed Heartbeat / Sleep Interactions:**
   - When the Mac slept (`pmset -g`: `sleep 1`, `networkoversleep 0`) or experienced transient Wi-Fi drops, heartbeats aged past `45s` (`reconnecting`) until the worker re-established HTTPS connectivity.

---

## 2. Stage 1 Verification & Resolution

- Verified LaunchAgent `com.pvs.cloud-worker` running (`PID 4931` -> upgraded to `PID 5377`), holding `cloud_worker.lock` and `pvs_engine.lock`, with `engine_ready: true` and `0` stuck jobs (`job_be3a403898f8` cleanly `cancelled`, `locked_by: null`).
- Updated [generate/page.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/app/generate/page.tsx) so cloud mode allows persistent job queueing cleanly with accurate Mac worker status messaging instead of a false local-mode HTTP `503` error.
- Updated [AppShell.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/components/AppShell.tsx) `loading_model` banner so cloud mode reports `"Mac Worker Online — Initializing Engine"` instead of `"FastAPI is connected (Supabase Cloud)"`.
