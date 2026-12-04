# Personal Voice Studio — Product Stability, UX & Speed Overhaul Report

**Production URL:** `https://your-studio-app.vercel.app`  
**Date:** 2026-12-01  
**Status:** Deployed & Verified (Frozen Stage 7F inference settings preserved pending owner approval)

---

## 1. UI/UX Audit & Improvements Implemented
- **Simplified `/generate` Primary Workflow ([generate/page.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/app/generate/page.tsx)):**
  - Streamlined into 4 immediate steps: **1. Voice Profile** → **2. Script** (defaults to `Write / Paste` with optional auto-title) → **3. Language** (`Auto` detection via Telugu Unicode `[\u0C00-\u0C7F]` + explicit `English` / `Telugu` pills) → **Generate Voice** primary button.
  - Moved `Project`, optional `Script Title`, `Max Chars / Section`, and `Section Pause` into a collapsible **Advanced Options** panel; removed the raw `Frozen Stage 7F Engine Settings` technical block from the main generation form.
  - Reduced active-job polling interval from `2500 ms` to `1500 ms` for faster playback readiness.
- **User-Friendly Status Labels & Error Hygiene ([AppShell.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/components/AppShell.tsx), [api.ts](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/lib/api.ts), [history/page.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/app/history/page.tsx)):**
  - Replaced developer jargon (`CPU Engine Ready (Stage 7F)`, `Mac Worker Offline`, `FastAPI is connected`) with product-grade status labels: **`Ready to Generate`**, **`Generation in Progress`**, **`Starting Engine...`**, **`Recovering Connection...`**, **`Generator Offline`**, **`Generator Error`**.
  - Sanitized cloud error messages in `formatApiErrorForUser()` (no raw `PGRST` codes or false `HTTP 503` warnings in cloud mode).
  - Added Cancel controls to `/history` alongside `/generate`.

## 2. Worker Reliability Root-Cause Summary
- **Root Causes Fixed:** (1) `httpx.Client` stale TCP pool after sleep/Wi-Fi drops (`_reset_client()` + exponential backoff in [supabase_client.py](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/backend/app/services/supabase_client.py)); (2) missing `"initializing"` (10s) and `"stopped"` heartbeats in [cloud_worker.py](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/backend/app/cloud_worker.py); (3) 15s active-inference heartbeats & `renew_job_lease` checks; (4) cooperative mid-ODE cancellation (`JobCancelledError` in [voice_engine.py](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/backend/app/services/voice_engine.py), verified `15.34s` abort); (5) LaunchAgent `ThrottleInterval=15` and `--poll-interval 2.0` in [com.pvs.cloud-worker.plist](file://<HOME_DIR>/Library/LaunchAgents/com.pvs.cloud-worker.plist).

## 3. Generation Pipeline Bottleneck & Timings
- **Bottleneck Breakdown (`exp0_baseline_cpu_t6_nfe32`):**
  - Model cold init: `5.33s`–`25s` (reused in memory across all jobs).
  - Queue claim wait: reduced from `~2.5s` avg (`5.0s` poll) to `~1.0s` avg (`2.0s` poll).
  - Text norm + Ref prep: `< 0.09s` cold / `0.0s` warm cached.
  - **`SPRING_F5` DiT sampling:** **`99.96%`** of total latency (`243.07s` TE / `272.92s` EN at `nfe=32`, `6` threads).
  - `Vocos` decode + export: `0.047s`–`0.053s`.
  - Frontend playback readiness poll: reduced from `2.5s` to `1.5s`.
- **Before vs. After (Experimental `nfe=16`, awaiting approval):**
  - Telugu short utterance (`2.261s` audio): `243.18s` (`107.55` RTF) → **`101.80s`** (`45.02` RTF, **`2.39x` faster**).
  - English short utterance (`1.355s` audio): `273.06s` (`201.52` RTF) → **`101.96s`** (`75.25` RTF, **`2.68x` faster**).

## 4. Production Deployment & Verification
- Frontend: `tsc --noEmit` (`0` errors), `npm run test` (`12/12` passed), `next build` (`13/13` routes), deployed to `https://your-studio-app.vercel.app`.
- Backend: `pytest backend/tests/ -q` (`10 passed`); LaunchAgent `com.pvs.cloud-worker` running (`PID 5769`, `engine_ready: true`, `ACTIVE_JOBS: []`).
- Real E2E production job (`job_807de47a62b9` EN + `job_279085dcc1a9` TE + `job_8933dad110e1` TE) and live Stage 4 cancellation (`15.34s` mid-ODE abort) verified end-to-end.

## 5. Always-On Inference Architecture Recommendation & Cost Estimate
Vercel serverless functions cannot run `SPRING_F5` (3 GB RAM, long execution, PyTorch/Vocos). To eliminate dependence on the owner's MacBook Pro and achieve `< 10–15s` generation for short scripts:

| Option | Hardware / Spec | Est. Speed (Short Script) | Security & Networking | Est. Monthly Cost |
| :--- | :--- | :--- | :--- | :--- |
| **1. Serverless / On-Demand GPU Worker (Recommended)** — e.g. **Modal** or **RunPod Serverless** (L4 / T4 16 GB VRAM) | 16 GB VRAM GPU, 16 GB+ RAM, Docker container running `cloud_worker.py` | **~5–15 seconds** (`RTF < 1.0`) | Outbound HTTPS to Supabase (`service_role` in platform secret manager); private storage unchanged | **~\$5–\$25 / month** (pay-per-second usage for 2 personal users) |
| **2. Dedicated Cloud GPU VM** — e.g. **AWS `g4dn.xlarge`** (T4 16 GB) or **RunPod Pod** | 4 vCPU, 16 GB RAM, NVIDIA T4 16 GB | **~5–15 seconds** (0s cold start) | Outbound HTTPS only, no public inbound ports needed | **~\$150–\$380 / month** (24/7) |
| **3. Always-On Apple Silicon Mini** — **Mac mini M2/M4 (16 GB)** at home/colocated | 16 GB unified RAM, AC power | **~30–60 seconds** (CPU) | Outbound HTTPS only, macOS Keychain | **\$0/mo recurring** after hardware purchase (~\$599+) |

**Migration Requirements:** Containerize `backend/app/cloud_worker.py` + `src/SPRING_F5/` (`device="cuda"`), store `SUPABASE_SERVICE_ROLE_KEY` in the cloud provider's secret store, keep existing Supabase RLS/RPC/Storage untouched.

## 6. Changes Requiring Owner Approval (Not Applied)
1. **Enable `nfe_step = 16`** in `FROZEN_ENGINE_CONFIG` (`2.39x–2.68x` faster on current Intel Mac; pending listening check of `exp2_cpu_t6_nfe16_te.wav`).
2. **AC Power Keep-Awake (`sudo pmset -c sleep 0 networkoversleep 1`)** if using the Intel Mac plugged in for unattended availability.
3. **Always-On Cloud GPU Worker Migration** (introduces recurring cloud billing).

## 7. Remaining Limitations
- While running on the Intel MacBook Pro, if the Mac sleeps, shuts down, or loses Wi-Fi, generation pauses and the UI transitions through `Recovering Connection...` (`45–120s`) to `Generator Offline` (`> 120s`).
- With frozen `nfe_step=32` on Intel i7-9750H CPU, short scripts still take `~3–5 minutes` (1–2 minutes requires either `nfe_step=16` approval or GPU migration).
