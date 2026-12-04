# Job Cancellation Audit (Phase 4 Stage 4)

**Scope:** Frontend (`/generate`, `/history`) -> `supabaseCloud.ts` -> `cancel_cloud_job` RPC -> `cloud_worker.py` -> `voice_engine.py`.

---

## 1. Gaps Found & Fixed

1. **60-Second Lease Poll Delay & Late-Cancel Upload Bug (`cloud_worker.py`):**
   - `_lease_loop()` previously checked `renew_job_lease` only every 60s, and `process_job()` did not check `cancel_or_lost` after the segment loop before `stitch_segments_and_export()`.
   - **Fix:** `_lease_loop()` now checks `renew_job_lease` every `15s`, and `process_job()` re-checks `cancel_req` / `cancel_or_lost` right before stitching/uploading.
2. **10-Minute Blocking `synthesize_segment()` (`voice_engine.py`):**
   - Previously, cancelling a running 1-segment job waited up to 10+ minutes for `SPRING_F5` to finish all 32 ODE steps.
   - **Fix:** Added optional `cancel_check` + `JobCancelledError` in [voice_engine.py](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/backend/app/services/voice_engine.py) using a temporary `register_forward_pre_hook` on `ema_model.transformer` (removed in `finally:`). Aborts safely between ODE steps (`~7s` granularity) without touching `src/SPRING_F5/` or killing the worker process.
3. **History Page Cancellation (`history/page.tsx` & `generate/page.tsx`):**
   - Added `Cancel` button on non-terminal jobs in [history/page.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/app/history/page.tsx) and improved `Cancel requested` / `Cancelling...` / `Cancellation failed` feedback in [generate/page.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/app/generate/page.tsx).
