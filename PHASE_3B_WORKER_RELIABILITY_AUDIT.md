# Phase 3B — Cloud Worker Reliability & Availability Audit

**Date:** 2026-12-01  
**Scope:** End-to-end reliability audit of `com.pvs.cloud-worker`, `backend/app/cloud_worker.py`, `backend/app/services/supabase_client.py`, macOS power settings (`pmset -g`), and frontend worker-status classification.

---

## 1. Root Causes Identified

1. **Stale `httpx.Client` Connection Pool After Sleep/Wake or Transient Wi-Fi Drops (`supabase_client.py`):**
   - `SupabaseWorkerClient` kept a single `httpx.Client` open indefinitely without resetting it on `httpx.TransportError` (`ConnectError`, `ConnectTimeout`) and retried immediately with zero backoff. After Mac sleep/wake, half-open TCP sockets caused repeated `ConnectError` failures in `cloud_worker.log`.
2. **Missing `"initializing"` Heartbeat During `SPRING_F5` Startup (`cloud_worker.py`):**
   - `cloud_worker.py` previously sent no heartbeat until `engine.initialize()` finished (`20–42s`), causing the website to show `Offline` during worker startup/respawn.
3. **Heartbeat Gap During Long CPU Inference (Fixed & Verified):**
   - `process_job()` previously updated `generation_jobs` leases every 60s without updating `worker_heartbeats`, causing `last_seen_at` to exceed `45s` during multi-minute CPU synthesis.
4. **Binary Frontend Status Classification (`supabaseCloud.ts`, `connection.ts`, `AppShell.tsx`, `settings/page.tsx`):**
   - Frontend treated any heartbeat `> 45s` old as hard `Offline`, did not surface `last_seen_at` or `current_job_id`, and could not distinguish *Initializing*, *Processing Job*, *Temporarily Reconnecting*, and *Offline*.
5. **macOS Sleep / Hardware Constraints (`pmset -g`):**
   - Observed `sleep 1`, `networkoversleep 0`, `powernap 0`, `lowpowermode 1`, `standby 1`. When the Mac sleeps or loses Wi-Fi, macOS suspends CPU and network; **no software change can keep a sleeping or powered-off Mac online 24/7**.

---

## 2. Fixes Implemented (Without Altering Frozen Stage 7F Inference)

- **[supabase_client.py](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/backend/app/services/supabase_client.py):** Added thread-safe `_reset_client()` on `httpx.TransportError` and exponential backoff with jitter (`0.5s`, `1.0s`, `2.0s`) on transport errors and HTTP `502/503/504`.
- **[cloud_worker.py](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/backend/app/cloud_worker.py):**
  - Sends `"initializing"` heartbeats (`engine_ready=false`, 10s interval) before and during `engine.initialize()`.
  - Sends active-job heartbeats every `15s` inside `process_job()` and clears `current_job_id` on completion.
  - Sends clean `"stopped"` heartbeat on `SIGTERM`/`SIGINT` exit.
- **[com.pvs.cloud-worker.plist](file://<HOME_DIR>/Library/LaunchAgents/com.pvs.cloud-worker.plist):** Retained `RunAtLoad=true`, `KeepAlive={SuccessfulExit=false}`, and added `ThrottleInterval=15` to prevent aggressive restart loops.
- **Frontend Status UI ([supabaseCloud.ts](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/lib/supabaseCloud.ts), [connection.ts](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/lib/connection.ts), [AppShell.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/components/AppShell.tsx), [settings/page.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/app/settings/page.tsx)):**
  - `ready` (`<= 45s`, `engine_ready=true`, idle)
  - `processing` (`<= 45s`, `engine_ready=true`, `current_job_id != null`)
  - `loading_model` (`<= 45s`, `engine_ready=false`, `status="initializing"`)
  - `reconnecting` (`45s < age <= 120s` grace window)
  - `offline` (`> 120s` or `status="stopped"` or no heartbeat)
  - `error` (`status="error"`)
  - Displays `Worker Last Seen` timestamp in sidebar and Settings.

---

## 3. Honest Hardware & Power Limitations

- If the MacBook Pro is shut down, lid-closed without external power/caffeine, or disconnected from Wi-Fi, remote inference cannot run and the website will accurately transition through `Reconnecting` (`45–120s`) to `Offline` (`> 120s`).
- For unattended remote availability while plugged into AC power, macOS System Settings → Energy/Battery can be set to prevent automatic sleep on power adapter (`sleep 0` / disable `lowpowermode` on AC), keeping lid/thermal safety intact.
