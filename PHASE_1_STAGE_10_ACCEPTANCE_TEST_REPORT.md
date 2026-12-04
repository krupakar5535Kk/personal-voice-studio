# Personal Voice Studio — Phase 1.0 Stage 10 Acceptance Test Report

**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Date:** November 28, 2026  

---

## 1. Automated Test Suite Results (Post-Final-Edit)

* **Backend Pytest Suite:** `.venv/bin/pytest -v backend/tests/` $\to$ **`10 passed, 1 warning in 3.71s`** (`StarletteDeprecationWarning` on `httpx` inside `fastapi/testclient.py:1`). Includes `300 / 1000 / 2000` chunking tests, `<300` & `>2000` `422`/`ValueError` checks, historical recording reactivation, consent `422`, path traversal, crash recovery, partial failure retry, segment regeneration, and job cancellation.
* **Frontend TypeScript Check:** `npm run typecheck` (`tsc --noEmit`) $\to$ **PASS** (`0` errors).
* **Frontend Unit Tests:** `npm run test` (`node --experimental-strip-types --test src/lib/__tests__/*.test.ts`) $\to$ **`6 passed, 0 failed`** (`357.0ms`).
* **Frontend Production Build:** `npm run build` $\to$ **PASS** (`11/11` routes compiled cleanly).

---

## 2. Real-CPU Synthesis Acceptance Runs (Frozen Stage 7F Settings)

All three acceptance runs executed via the live Next.js website (`http://localhost:3000/generate`) $\to$ Stage 8 FastAPI (`http://127.0.0.1:8000`) $\to$ real `GenerationWorker` $\to$ real `SPRING_F5 + Vocos` (`device="cpu"`, `cfg_strength=2.0`, `nfe_step=32`, `sway_sampling_coef=-1.0`, `speed=1.0`, `ode_method="euler"`, `use_ema=True`):

| Run | Job ID | Profile & Ref Recording | Language / Input | Sections | Audio Dur | CPU Gen Time | RTF |
|---|---|---|---|---:|---:|---:|---:|
| **EN Acceptance** | `job_cd5762ceebfc4739` | `Krupakar Voice` (`english_ref_7e.wav`) | `en` / `"Welcome to Personal Voice Studio. Ready."` | `1/1` | `2.699s` | `321.28s` (`5m 21s`) | `119.05x` |
| **TE Acceptance** | `job_60b41bccb3c94625` | `Krupakar Voice` (`telugu_ref_7e.wav`) | `te` / `"నమస్కారం అండి. ఇది తెలుగు పరీక్ష."` | `1/1` | `2.741s` | `244.93s` (`4m 05s`) | `89.35x` |
| **Mixed Long-Form** | `job_4c6ff17221194e97` | `Krupakar Voice` (`telugu_ref_7e.wav`) | `te` (mixed script) / `"Welcome to Voice Studio. ఈరోజు మనం తెలుగు మరియు ఇంగ్లీష్ పరీక్షిస్తున్నాము."` (`chunk_max_chars=40`, `pause_ms=350`) | `3/3` | `6.737s` | `729.35s` (`12m 09s`) | `108.25x` |

---

## 3. Requirement Classification Matrix

| Requirement | Classification | Evidence |
|---|---|---|
| Real CPU English generation through Website + API | **PASS** | `job_cd5762ceebfc4739` completed (`2.699s` WAV/MP3/SRT), played in `/exports` (`206`), downloaded in browser. |
| Real CPU Telugu generation through Website + API | **PASS** | `job_60b41bccb3c94625` completed (`2.741s` WAV/MP3/SRT), played in `/exports` (`206`), downloaded in browser. |
| Mixed Telugu-English script handling & chunking | **PASS** | `job_4c6ff17221194e97` split cleanly into 3 ordered sections (`EN` + `TE`), stitched with `350ms` pauses, SRT verified. |
| Historical recording reactivation (`Set Active`) | **PASS** | Switched `Krupakar Voice` between `english_ref_7e.wav` and `telugu_ref_7e.wav` in `/profiles` & verified in `test_api_e2e.py`. |
| Profile & recording provenance isolation in History/Exports | **PASS** | `/history` preserves `english_ref_7e.wav` on EN job and `telugu_ref_7e.wav` on TE/Mixed jobs. |
| Consent enforcement | **PASS** | Verified `422` via API (`consent_confirmed: false`) and disabled submit button on `/profiles` modal. |
| Multi-section worker, retry, single-section regen & export | **PASS** *(see note)* | Real 3-section stitching/pause/WAV/MP3/SRT/section playback passed on CPU (`job_4c6ff17221194e97`); failure retry & regen verified via Stage 8 `pytest` + Stage 9 `FastUITestEngine` browser E2E. |
| Section limit upgraded to `300..2000` (default `2000`) | **PASS** | Backend (`config`, `schemas`, `chunker`), frontend (`generate`, `scripts`, `format`), `pytest` (`300/1000/2000`), and browser UI (`min=300, max=2000, value=2000`) verified. |
| Backend Disconnected defect resolution & auto-recovery | **PASS** | Offline $\to$ `200 OK` auto-recovery without manual refresh verified on `http://localhost:3000/settings`; CORS verified for `localhost:3000` & `127.0.0.1:3000`. |
| Browser refresh during active CPU job | **PASS** | Reloaded `/generate` during active `job_cd5762ceebfc4739` (`running`, `0:28`); monitor resumed automatically. |
| Responsive desktop (`1440×960`) & mobile (`390×844`) layouts | **PASS** | `0` overflowing elements across `47` checked elements at `390×844` on `/generate`; `0` console errors. |
| **Brother Voice profile & real-CPU generation** | **PENDING / BLOCKED** | Original OGG preserved (`brother_original.ogg`) and inspected; exact transcript and Brother's explicit consent are not yet supplied. |
| **Subjective voice similarity & Telugu pronunciation quality** | **NOT TESTED (Owner Listening Pending)** | Automated checks verify technical file integrity only; Project Owner listening review is required per Section 3. |

---

## 4. Updated Screenshots (`docs/stage10_screenshots/`)

* [01_dashboard.png](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/docs/stage10_screenshots/01_dashboard.png) — Dashboard (`1440×960`)
* [02_profiles.png](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/docs/stage10_screenshots/02_profiles.png) — My Voice Profiles with `"Set Active"` history controls
* [03_generate_en_te_2000.png](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/docs/stage10_screenshots/03_generate_en_te_2000.png) — Voice Generation Studio showing `2000` default chunk limit and completed 3-section mixed job
* [04_history_provenance.png](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/docs/stage10_screenshots/04_history_provenance.png) — Generation History showing exact `english_ref_7e.wav` vs `telugu_ref_7e.wav` provenance across all 3 jobs
* [05_exports_mixed.png](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/docs/stage10_screenshots/05_exports_mixed.png) — Audio and Exports Mastering Console for `job_4c6ff17221194e97`
* [06_mobile_generate_fixed.png](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/docs/stage10_screenshots/06_mobile_generate_fixed.png) — Mobile (`390×844`) Voice Generation view (`0` overflowing elements verified)
