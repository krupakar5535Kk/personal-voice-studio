# Final End-to-End Test Report — Personal Voice Studio

**Production URL:** `https://your-studio-app.vercel.app`  
**Authorized Test Account:** `owner@example.com` (`<OWNER_USER_UUID>`)  
**Date:** 2026-11-29

---

## 1. Real Production Generation Job Record

- **Project:** `Step 6 Production Verification` (`prj_c0a6deb0ddd2`)
- **Voice Profile:** `Krupakar Voice` (`vp_7b986bdd8d5840f7`, consent confirmed)
- **Reference Recording:** `english_ref_7e.wav` (`rec_7f454589336e453e`, `en`, `10.15s`, `valid`)
- **Script:** `Step 6 Short English Test` (`scr_5a40def8aad2`):  
  `"Hello, this is a final end-to-end production verification of Personal Voice Studio."`
- **Job ID:** `job_807de47a62b9`
- **Language / Settings:** `en`, `text_source: original`, `chunk_max_chars: 2000`, `pause_ms: 350`

### Job Lifecycle & Timestamps

| Event | Timestamp (UTC) | Evidence |
| :--- | :--- | :--- |
| Job Submitted (`submit_cloud_job`) | `2026-11-29T17:23:09.712271+00:00` | `generation_jobs.created_at` |
| Claimed by Mac Worker (`macs-MacBook-Pro.local-34667`) | `2026-11-29T17:23:10.43623+00:00` | `generation_jobs.started_at` / `cloud_worker.log` (`22:53:11 IST`) |
| Segment `seg_bed194735e03` Synthesized (CPU) | `2026-11-29T17:33:49.098985+00:00` | `generation_time_seconds: 636.809s` |
| Uploaded, Verified & Completed | `2026-11-29T17:34:23.680861+00:00` | `generation_jobs.completed_at` / `cloud_worker.log` (`23:04:21 IST`) |

---

## 2. Uploaded Output & Audio Metadata (`aud_e352f2702fd4462b`)

- **Bucket:** `generated-outputs` (private)
- **WAV Path:** `<OWNER_USER_UUID>/job_807de47a62b9/job_807de47a62b9.wav` (`269,868` bytes)
- **MP3 Path:** `<OWNER_USER_UUID>/job_807de47a62b9/job_807de47a62b9.mp3` (`114,284` bytes)
- **SRT Path:** `<OWNER_USER_UUID>/job_807de47a62b9/job_807de47a62b9.srt`
- **Format / Properties:** `WAV/PCM_16`, `24000 Hz`, `1` channel (Mono), `5.621333s` (`0:05`), RMS `-26.76 dBFS`, peak amplitude `0.3932`

---

## 3. Remote Playback, Download & Suite Results

| Verification | Result | Details |
| :--- | :---: | :--- |
| Authenticated Web Playback | **PASS** | Clicked `Play` in Master Stitched Audio player on `https://your-studio-app.vercel.app`; seek slider progressed `5.3s` -> `5.6s` (`0:05 / 0:05`). |
| Remote MP3 Download | **PASS** | `job_807de47a62b9.mp3` (`114,284` bytes) downloaded via signed URL in browser. |
| Remote WAV Download | **PASS** | `job_807de47a62b9.wav` (`263.5 KB` / `269,868` bytes) downloaded via signed URL in browser. |
| Frontend Typecheck & Unit Tests | **PASS** | `tsc --noEmit` (0 errors); `npm run test` (`12/12` passed). |
| Backend Test Suite | **PASS** | `.venv/bin/pytest backend/tests/ -q` (`10 passed` in `4.14s`). |
| Browser Network & Console | **PASS** | `0` console errors; `0` requests to `localhost` or `127.0.0.1`. |
