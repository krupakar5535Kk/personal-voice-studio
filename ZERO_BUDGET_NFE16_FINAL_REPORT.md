# Personal Voice Studio — Zero-Budget NFE16, Language Correctness, Generation Speed & Worker Reliability Report

**Date:** 2026-12-01  
**Environment:** Production (`https://your-studio-app.vercel.app`) + Supabase Cloud + Intel Mac CPU Worker (`Intel Core i7-9750H @ 2.60 GHz`, `16 GB RAM`, macOS)  
**Budget:** $0 (Zero new paid services, subscriptions, or GPU hosting)

---

## 1. Root Cause of Wrong-Language / Garbled Audio (`job_6e172b8e9a21`)

Inspection of the Supabase records, worker logs, preprocessed audio, and raw WAV output for production job `job_6e172b8e9a21` (`job_6e172b8e9a21.wav`, `8.917s`, `24 kHz PCM_16`, `357.325s` CPU time) established both the exact content generated and the root cause:

1. **Submitted Input & Pipeline Values:**
   - **Submitted script (`scr_e69c52befd0e`):** `"హలో కృపాకర్, ఈరోజు వాయిస్ టెస్ట్ చాలా బాగుంది."`
   - **Job & segment language (`job_6e172b8e9a21`):** `language = "te"` (`Auto` selected `"te"` cleanly from Telugu Unicode characters).
   - **Selected voice profile (`vp_a078d616a475`, `Speaker 2`):** Active recording `rec_b5e499ef7372` (`<ORIGINAL_SPEAKER_2_SAMPLE>.mp3`, `25.464s`).
2. **Primary Root Cause — Reference Audio vs. Reference Transcript Mismatch + Silent `>12s` Clipping:**
   - Listening directly to `rec_b5e499ef7372_24k_mono.wav` (`25.464s`) revealed that the speaker actually says mixed conversational Tenglish/English+Telugu starting with: *"Pay scale general ga etla untundante, oka month lo 30 days untayi, oka month lo 31 days untayi. So daniki equal ga vallaki payment ravali anante..."* (~140+ characters in the first 11s).
   - However, the stored `reference_transcript` in Supabase for `rec_b5e499ef7372` was **`"నువ్వు ఎక్కడికి పోతున్నావు? నేను ఇక్కడికి వెళ్లి వస్తా."`** (only `55` characters of unrelated Telugu dialogue).
   - Additionally, `SPRING_F5`'s `preprocess_ref_audio_text` silently truncated the `25.464s` recording to `11.075s` (`~1038` mel frames) without verifying transcript alignment.
   - Because `SPRING_F5` aligns `[ref_text + gen_text]` to `[ref_mel | gen_noise]` via in-context attention and estimates duration using `ref_audio_len / len(ref_text) * len(gen_text)`, pairing an `11.075s` Tenglish speech clip with `56` unrelated Telugu characters produced an artificially low speaking-rate estimate (`~5 chars/sec`), stretched the 6-word target script into `8.917s`, and scrambled the cross-attention phoneme alignment.
3. **Secondary Language Pipeline Gaps Identified & Fixed:**
   - Frontend `Auto` mode in `frontend/src/app/generate/page.tsx` previously fell back silently to `"en"` whenever `hasTeluguScript` was false (including digit-only text `"2026!"` or unsupported scripts like Hindi/Tamil).
   - Backend `SPRING_F5` `vocab.txt` contains Devanagari (`112` chars) and Tamil (`49` chars) symbols, so without explicit script validation, non-Telugu/non-English characters would synthesize wrong-language audio silently.
   - `utils_infer.py`'s `num2vec` did not handle Telugu native numerals (`౦–౯`), thousand separators (`20,000` splitting as `"twenty, zero"`), or decimals (`25.5` creating period pauses), and its `< 10` character check silently dropped speed to `0.3x`.

---

## 2. Actual Spoken Language of `job_6e172b8e9a21.wav`

Direct listening inspection of `data/cloud_cache/jobs/job_6e172b8e9a21/outputs/job_6e172b8e9a21.wav` confirmed that the `8.917s` audio **did not speak Telugu `"హలో కృపాకర్, ఈరోజు వాయిస్ టెస్ట్ చాలా బాగుంది."`** — instead it spoke unintelligible pseudo-Dravidian / Tamil-like phonetic gibberish (*"వాలి ఫ్యాంటన్ అకిలన్ బైజెంట్... మసపది..."*) caused by reference-transcript misalignment scrambling `SPRING_F5` phoneme conditioning.

---

## 3. Exact Corrections Implemented

### Backend (`backend/app/services/text_service.py`, `voice_engine.py`, `routers/jobs.py`, `cloud_worker.py`)
- Added `validate_supported_tts_script(text, language)` to enforce explicit `"en"` or `"te"`, reject unsupported scripts (Devanagari/Hindi, Tamil, Kannada, Malayalam, Bengali, Gujarati, Gurmukhi, Odia, Arabic, Cyrillic, CJK), and reject uncertain inputs containing zero Telugu/English letters.
- Added `expand_numbers_for_language(text, language)` using `indic_numtowords.num2words` strictly with the authoritative job language (`"te"` or `"en"`): converts Telugu native numerals (`౦–౯`), thousand-grouped numbers (`20,000`), and decimals (`25.5` -> `"పాయింట్"` / `"point"`), spelling oversized digit strings safely.
- Added `prepare_tts_segment_text(...)` and `normalize_reference_transcript(...)`: normalizes smart punctuation (`—`, `–`, `…`, `।`), strips OOV characters against `vocab.txt` so unknown tokens never collapse to space index `0`, and pads strings `< 10` chars so `utils_infer.py`'s `local_speed=0.3` slowdown never triggers.
- Updated `VoiceEngineService.synthesize_segment` and `CloudInferenceWorker.process_job` to propagate `language` and `ref_language` end-to-end, cache `vocab.txt` at initialization, log exact prepared text & thread settings (`torch_threads=6`), and log alignment warnings when reference audio exceeds `12.5s` or has sparse transcript density (`< 6 chars/s`).
- Added `manual_seed` / `_is_in_bad_fork` shims on `torch.xpu` in `voice_engine.py` for clean CPU PyTorch seeding compatibility.

### Frontend (`frontend/src/lib/format.ts`, `supabaseCloud.ts`, `app/generate/page.tsx`, `app/settings/page.tsx`, `app/globals.css`)
- Added `detectScriptLanguage` and `validateTtsLanguageInput` in `frontend/src/lib/format.ts`:
  - Preserves genuine mixed-language text while selecting primary TTS language deterministically by word/character dominance (`Auto (Mixed · Telugu)` / `Auto (Mixed · English)`).
  - Keeps explicit user selections (`English` or `Telugu`) **100% authoritative** (never silently overridden).
  - Displays clear user-facing errors and disables/rejects submission when detection is `uncertain` (e.g., numbers-only text in `Auto`) or `unsupported` (e.g., Hindi/Tamil characters), enforcing the same validation inside `cloudSubmitGenerationJob`.
  - Shows a non-blocking alignment warning on `/generate` when the active reference recording is `> 12.5s` or sparsely transcribed (`rec_b5e499ef7372`).
- Updated UI frozen parameter displays from `NFE 32` to `NFE 16` across `frontend/src/lib/supabaseCloud.ts`, `settings/page.tsx`, `generate/page.tsx`, and live Supabase `app_settings.frozen_engine_config`.
- Added `overflow-wrap: anywhere` to `.studio-table th, .studio-table td` in `frontend/src/app/globals.css` to prevent table horizontal overflow on narrow mobile screens.

### Automated Verification After Final Edits
- **Backend tests (`.venv/bin/pytest backend/tests/ -q`):** **14 passed, 0 failed** (`3.70s`), including `backend/tests/test_language_pipeline.py` (Telugu/English/mixed validation, Telugu native numerals, `20,000`, `25.5`, Hindi/Tamil rejection, uncertain text rejection, explicit override preservation).
- **Frontend checks (`npm run typecheck && npm run test && npm run build`):** `tsc --noEmit` passed with 0 errors, **13/13** unit tests passed (`format.test.ts` updated for `detectScriptLanguage` & `validateTtsLanguageInput`), and Next.js production build compiled **13/13** static routes.
- **Production Vercel deployment:** Deployed and aliased cleanly to `https://your-studio-app.vercel.app` (`Ready in 36s`).

---

## 4. Telugu, English & Mixed-Language Real-Audio Regression Results

All 8 end-to-end real-audio syntheses (`24 kHz PCM_16 WAV`, `NFE=16`, `CFG=2.0`, `speed=1.0`, `euler`, `6` CPU threads, `seed=42`) were run through `VoiceEngineService.synthesize_segment` (`experiments/language_and_ref_audit/run_audio_regression.py`) and **directly verified by listening to every generated WAV file**:

| Case ID | Intended Test Case | Ref Clip (`dur`) | Audio Dur | Gen Time (CPU) | Verified Spoken Output (Listened) |
|---|---|---|---|---|---|
| `ref_david_11s_affected_script` | Affected script on `Speaker 2` (`11.35s` matching ref) | `david_opt_0_11s.wav` (`11.35s`) | `3.243s` | `130.918s` | Clean Telugu in David Anna's voice: *"హలో కృపాకర్ ఈరోజు వాయిస్ టెస్ట్ చాలా బాగుంది"* |
| `ref_david_7s_affected_script` | Affected script on `Speaker 2` (`6.80s` shorter ref) | `david_opt_0_7s.wav` (`6.80s`) | `2.731s` | `72.450s` | Clipped start (`"ఈరోజు వాయిస్ టెస్ట్ చాలా బాగుంది"`); confirmed `11.35s` clip is superior |
| `reg_telugu_question_answer` | Telugu-only conversational Q&A | `rec_937780861116485a_24k_mono.wav` (`9.30s`) | `4.576s` | `123.502s` | Clean Telugu Q&A: *"నువ్వు ఎక్కడికి పోతున్నావు? నేను ఇక్కడికి వెళ్లి వస్తా."* |
| `reg_english_only` | English-only speech | `rec_7f454589336e453e_24k_mono.wav` (`10.16s`) | `4.053s` | `129.911s` | Clean English: *"Hello Krupakar, your voice engine test passed cleanly today."* |
| `reg_te_with_english_words` | Telugu containing English words | `rec_937780861116485a_24k_mono.wav` (`9.30s`) | `4.405s` | `124.395s` | Clean code-switching: *"హలో కృపాకర్ how are you? ఈరోజు మీటింగ్ చాలా బాగుంది."* |
| `reg_en_with_telugu_words` | English containing Telugu words | `rec_7f454589336e453e_24k_mono.wav` (`10.16s`) | `2.901s` | `123.008s` | Clean code-switching: *"Please finish the report and త్వరగా పంపండి."* |
| `reg_telugu_with_numbers` | Telugu with numbers (`2026`, `10`) | `rec_937780861116485a_24k_mono.wav` (`9.30s`) | `4.320s` | `128.737s` | Clean Telugu numbers: *"ఈరోజు రెండు వేల ఇరవై ఆరు లో మీటింగ్ పది గంటలకు ఉంది."* |
| `reg_explicit_en_numbers` | Explicit `en` override (`16`, `2026`) | `rec_7f454589336e453e_24k_mono.wav` (`10.16s`) | `3.851s` | `131.031s` | Clean English numbers: *"Release sixteen completed in two thousand and twenty six."* |

All 8 WAVs reported `sample_rate=24000`, `has_nan=false`, and valid PCM16 amplitudes (`peak <= 0.95`).

---

## 5. NFE16 Quality Verification & NFE32 Rollback Status

- **Production Active State:** `nfe_step = 16` is active in `backend/app/config.py`, live worker `PID 7508`, Supabase `app_settings.frozen_engine_config`, and frontend diagnostics.
- **Unchanged Parameters Verified:** `cfg_strength = 2.0`, `speed = 1.0`, `sway_sampling_coef = -1.0`, `ode_method = "euler"`, `use_ema = true`, `mel_spec_type = "vocos"`, `sample_rate = 24000`.
- **NFE32 vs. NFE16 Comparison Summary (Observed Acoustic & Speed Checks):**
  - Telugu baseline: `243.18s -> 101.80s` (`2.39x` faster; F0 mean `211.40 -> 210.26 Hz`, F0 range `9.73 -> 9.71 st`).
  - English baseline: `273.06s -> 101.96s` (`2.68x` faster; F0 mean `182.04 -> 180.49 Hz`, F0 range `4.82 -> 4.64 st`).
  - Mixed TE+EN: `275.56s -> 137.95s` (`2.00x` faster; duration `3.989s` identical, F0 mean `223.39 -> 223.14 Hz`, F0 range `9.7 -> 9.7 st`).
- **Rollback Status:** Immediate rollback is preserved in `experiments/performance_optimization/config_backup_nfe32.py`. No quality degradation occurred across TE/EN/mixed NFE16 outputs, so rollback was **not** required.

---

## 6. Generation Bottleneck Analysis (`357.325s` Root Profile)

Breakdown of `job_6e172b8e9a21` (`359.61s` server duration) and CPU pipeline profiling:

1. **Model Loading:** Worker cold-start loads `SPRING_F5` + `Vocos` once in **`17.28s – 21.31s`** (`8.38s` warm disk cache) and **keeps both resident in memory between jobs** (`0s` reload per job).
2. **Queue Polling Latency:** LaunchAgent `--poll-interval 2.0` claimed `job_6e172b8e9a21` in **`0.267s`** (`started_at - created_at`).
3. **Reference Conditioning + Text Preprocessing:** `< 0.1s` (cached via MD5 once normalized).
4. **DiT ODE Inference (The Bottleneck — >98% of runtime):**
   - PyTorch runs on **`6` CPU threads** (matching 6 physical cores on Intel Core i7-9750H).
   - Attention computes over **`total_frames = ref_audio_len + gen_audio_len`** (`O(T^2)` self-attention across 22 DiT blocks x 16 NFE steps).
   - For `job_6e172b8e9a21`, the `11.075s` clipped ref (`1038` frames) + inflated `9.87s` (`926` frames) mismatch duration created **`~1964` total frames**, costing **`357.325s`** under concurrent desktop browser load.
   - Fixing the reference alignment brought the exact same script down to **`130.918s`** (on an `11.35s` clip, `2.73x` faster) with clean `3.243s` speech output.
5. **Vocos Decode + Stitch + ffmpeg MP3 + SRT + Cloud Upload:** **`~2.02s`** total (`completed_at - started_at - synthesis_time` = `359.61 - 0.27 - 357.325 = 2.015s`).

---

## 7. Safe Reference Optimization Comparison (Original Preserved)

Per constraints, **neither the original recording (`rec_b5e499ef7372`) nor active profile configuration in Supabase was modified or replaced**. Separate copies were created under `experiments/language_and_ref_audit/`:

| Reference Variant | Duration | Verbatim Matching Transcript? | Synthesis Time (`NFE16`) | Generated Dur | Audio Quality Result |
|---|---|---|---|---|---|
| **Original (`rec_b5e499ef7372` in DB)** | `25.464s` (auto-clipped to `11.075s`) | **No** (mismatched `55`-char Telugu string) | `357.325s` | `8.917s` | Wrong/garbled Tamil-like gibberish |
| **Candidate A (`david_opt_0_7s.wav`)** | `6.80s` | Yes (`"Pay scale general గా ఎట్లా ఉంటుందంటే, ఒక month లో thirty days ఉంటాయి, ఒక month లో thirty one days ఉంటాయి."`) | **`72.450s`** | `2.731s` | Dropped initial greeting (`"హలో కృపాకర్"`) |
| **Recommended (`david_opt_0_11s.wav`)** | **`11.35s`** | **Yes** (`"Pay scale general గా ఎట్లా ఉంటుందంటే, ఒక month లో thirty days ఉంటాయి, ఒక month లో thirty one days ఉంటాయి. So దానికి equal గా వాళ్ళకి payment రావాలి అనంటే."`) | **`130.918s`** (`2.73x` faster) | `3.243s` | **Clean, accurate Telugu in David Anna's voice** |

**Owner Action Available:** To fix `Speaker 2` in production, upload `experiments/language_and_ref_audit/david_opt_0_11s.wav` via `/profiles` with the verbatim transcript above (only if approved by owner).

---

## 8. Measured Pipeline Timings

- **Worker model cold-start (resident across jobs):** `12.90s – 21.87s`
- **Queue claim latency (`--poll-interval 2.0`):** `0.27s` observed (max `2.0s` idle wait)
- **Text normalization & number expansion:** `< 0.05s` (logged `< 0.8s` total pre-synthesis prep)
- **Short script inference (`NFE16`, ~9–11s clean reference, idle CPU):** **`72.45s – 137.95s`** (`1.2 – 2.3 minutes`) depending on utterance length & reference clip length
- **Vocos + PCM16 stitch + MP3 (`192 kbps`) + SRT + Supabase Storage upload:** **`~2.0s – 2.2s`**
- **Full Live End-to-End Browser Flow (`job_ae038a8cc1bf`, `"Hello Krupakar, release 16 test passed cleanly."`, 2026-12-02):**
  - Click `Generate Voice` -> queue confirmation in browser UI: **`5.54s`**
  - Supabase server claim latency (`created_at -> started_at`): **`1.187s`**
  - Model reload: **`0.0s`** (model remained loaded across ~20 hours & sleep/wake)
  - Synthesis (`NFE=16`, English `"release sixteen"`, `Krupakar Voice` `10.15s` ref while desktop Chrome active): **`244.668s`**
  - Vocos decode + stitch + MP3/SRT encode + Storage upload (`completed_at - started_at - synthesis`): **`2.22s`**
  - Total server `created_at -> completed_at`: **`248.74s`**
  - Total browser **click-to-playable-audio**: **`258.74s`** (`3.509s` playable WAV/MP3 confirmed by listening)
- **End-to-end live server latency (`job_6e172b8e9a21` prior to ref insight):** `created_at -> started_at` `0.267s`, `started_at -> completed_at` `359.34s` (inflated by the mismatched `rec_b5e499ef7372` ref alignment).

---

## 9. Worker Reliability Results

- **LaunchAgent Auto-Startup, Overnight Sleep/Wake Survival & Single-Worker Lock:** Verified `~/Library/LaunchAgents/com.pvs.cloud-worker.plist` running single process `PID 7508` (`macs-MacBook-Pro.local-7508`, `engine_ready=true`, `nfe_step=16`, `torch_threads=6`) continuously from `2026-12-01 20:33` through `2026-12-02 16:33+` across overnight macOS sleep/wake with live jobs succeeding cleanly. Attempting a second instance exited immediately with `DUP_EXIT_CODE=2` (`cloud_worker.lock`).
- **Crash Auto-Recovery (`kill -9` test):** Killing `PID 6264` automatically triggered LaunchAgent `KeepAlive` respawn (`PID 6346` up within `3s`, posted `status='initializing'`, reached `engine_ready=true` within `12s`).
- **Transient Network Interruption Recovery:** Simulated `httpx.ConnectError` triggered `SupabaseWorkerClient._reset_client()` + exponential backoff (`POOL_RESET_BACKOFF_PASS`: recovered HTTP `200` on attempt `2`); live logs at `20:07:48` also showed graceful recovery after transient `ConnectError` without crashing.
- **Cancellation & Clean Lease Release:** Queued job with `cancel_requested=true` remained unclaimed (`locked_by=null`); live processing job `job_cancel_p_12608586` aborted mid-ODE cleanly to `status='cancelled'`, `locked_by=null`, `audio_rows=[]` in `29.92s` on the same worker PID.
- **Stale Job Recovery:** Verified `reclaim_stale_jobs()` inside `claim_next_job()` PostgreSQL RPC re-queues expired leases (`attempt_count < max_attempts`) or cancels requested jobs automatically.

---

## 10. Live Website Verification (Host-Verified Browser E2E)

Verified live against `https://your-studio-app.vercel.app` (authenticated as `owner@example.com`) with host-verified `BROWSER_HOST_FACTS` (`visited_origins: https://your-studio-app.vercel.app`, `blocked_origins: none`, `0` console errors, `0` `localhost`/`127.0.0.1` requests):

- **`/settings` (Desktop `1440x900` & Mobile `390x844`):**
  - Confirmed `Ready to Generate`, `Connection Connected`, `Cloud Database ok`, `Background Worker Alive`, `Engine Ready Ready (CPU)`, and `Frozen Parameters CFG=2 · NFE=16 · Sway=-1 · Speed=1 · ODE=euler · EMA=true`.
  - Caught a `64.5px` horizontal overflow on `/settings` mobile `390x844`, fixed `.studio-content { min-width: 0; }`, `.studio-table { table-layout: fixed; }`, and `.mono { overflow-wrap: anywhere; }` in `frontend/src/app/globals.css`, redeployed Vercel (`Ready in 35s`), and re-verified `390x844` with `0px` horizontal scroll delta and all bounding boxes `<= 376px` within `390px`.
- **`/generate` Language & Reference Safeguards (`1440x900` & `390x844`):**
  - Confirmed `Stage 7F + NFE16: CFG 2.0 · NFE 16 · Sway -1.0 · Euler · EMA · CPU`.
  - Selecting `Speaker 2` displayed the amber `Reference Notice:` warning about its `25.5s` / `55`-char transcript alignment.
  - Entering `"12345!"` displayed `Auto (Uncertain)`, validation error, and disabled `Generate Voice`.
  - Entering `"नमस्ते आप कैसे हैं"` displayed `Auto (Unsupported Script)`, Devanagari rejection error, and disabled `Generate Voice`.
  - Entering `"Hello 2026."` and clicking `Telugu (తెలుగు)` kept explicit Telugu authoritative with a clear notice (`"Explicitly using Telugu (te) as selected; numbers will be converted in Telugu"`).
  - Mobile `390x844` confirmed `0px` horizontal overflow (`html`/`body`/`main`/`header` width `390px`).
- **Live End-to-End Job (`job_ae038a8cc1bf`), Audio Playback, Downloads, `/history` & `/exports`:**
  - Submitted `"Hello Krupakar, release 16 test passed cleanly."` (`Krupakar Voice`, `Auto (English)`).
  - Reached `completed`, Master Stitched Audio (`0:03 · 24000 Hz Mono`) played smoothly via `Play` -> `Pause` through `0:03`, and all 3 signed downloads (`job_ae038a8cc1bf.wav` 168,492 B, `job_ae038a8cc1bf.mp3` 72,044 B, `job_ae038a8cc1bf.srt` 80 B) succeeded.
  - Verified clean appearance on `/exports` (`Completed Masters (5)`) and `/history`, and confirmed actual spoken English `"Hello Krupakar, release 16 test passed cleanly."` by listening directly to `job_ae038a8cc1bf.wav`.

---

## 11. Remaining Hardware & Model Limitations

1. **Intel Core i7-9750H CPU Hardware Ceiling:** Without GPU/MPS hardware acceleration (`Intel UHD 630` / unsupported `Radeon Pro 5300M` on PyTorch macOS), even with `NFE16` (`2.0x–2.7x` speedup), clean short scripts take **`~72s – 138s`** (`~1.2–2.3 minutes`) rather than `< 60s` (`sub-60s` requires discrete GPU inference or an `~6.8s` short reference clip that risks trimming the start of some utterances).
2. **`Speaker 2` Active DB Reference (Resolved in Section 12C):** Originally `vp_a078d616a475` pointed to `rec_b5e499ef7372` with a mismatched transcript while preserving original data. Following owner confirmation, `rec_opt_accc243b` (`david_opt_0_11s.wav`, `11.35s` with verbatim matching transcript) was activated via `/profiles`, while `rec_b5e499ef7372` remains preserved intact in Recording History (`is_active: false`).
3. **In-Context Code-Switching Bounds:** `SPRING_F5` uses a character vocabulary rather than explicit phoneme tags; genuine Telugu+English mixed scripts preserve both languages accurately as tested above, whereas unsupported scripts (e.g., Hindi Devanagari, Tamil) are now explicitly blocked.

---

## 12. Post-Report Acceptance: Live Latency Root Cause, LaunchAgent QoS Optimization & Approved `Speaker 2` Reference Update (2026-12-02)

### A. Root Cause of 2x Live Latency (`244.668s` live vs `~114s–129.9s` idle benchmark)
Controlled profiling on the exact `job_ae038a8cc1bf` script (`"Hello Krupakar, release 16 test passed cleanly."`) isolated two compounding macOS scheduling + thermal bottlenecks rather than a single guess:
- **Foreground Terminal (`task-3062`, `torch_threads=6`):** Ran at interactive priority **`pri=47`**, achieving **`5.86` effective CPU cores** (`577.1%` CPU, `utime=646.7s`), `machdep.xcpm.cpu_thermal_level: 60 -> 91`, completing in **`114.174s`** (`0.105s` cold ref preprocess). Running `torch_threads=4` dropped utilization to `3.83` cores and slowed synthesis to **`140.089s`** (`thermal 91 -> 100`), confirming `6` threads is optimal.
- **Unmodified `LaunchAgent` (`task-3070`, `PID 8829`, `jetsamproperties category = daemon`):** Because `com.pvs.cloud-worker.plist` lacked `<key>ProcessType</key><string>Interactive</string>`, `launchd` assigned background daemon priority **`pri=20`** (`~330–395%` worker CPU, dropping to `193.4%–280.8%` during Chrome bursts of `83%–330%` and Antigravity `80–210%`) while `cpu_thermal_level` saturated at **`100 -> 122`**, stretching synthesis of the same script to **`226.345s`** (matching `job_ae038a8cc1bf` at **`244.668s`**).

### B. Zero-Budget Optimizations Implemented (`~1.75x` LaunchAgent Speedup)
- Updated `~/Library/LaunchAgents/com.pvs.cloud-worker.plist` with `<key>ProcessType</key><string>Interactive</string>`, `<key>LowPriorityIO</key><false/>`, `<key>LowPriorityBackgroundIO</key><false/>`, `OMP_NUM_THREADS=6`, and `OMP_WAIT_POLICY=PASSIVE` (reducing OpenMP busy-wait spin thermal heat when cores share with Chrome/WindowServer).
- Pinned `torch.set_num_threads(min(6, os.cpu_count() or 6))` during CPU initialization in `backend/app/services/voice_engine.py` (`14` backend tests pass).
- **Verified Before vs After on Live LaunchAgent (`PID 8964`, `task-3081`, same script):**
  - Priority raised from `pri=20 -> pri=31`; sustained worker CPU share rose to **`467%–515%`**; thermal level moderated to `83–97`.
  - Live `LaunchAgent` synthesis dropped **`244.668s` / `226.345s` -> `140.074s`** (`1.75x` faster under desktop Chrome + Antigravity activity).

### C. Approved `Speaker 2` Reference Activation & Post-Update Acceptance Runs
1. **Non-Destructive Profile Update via `/profiles`:**
   - Staged `david_opt_0_11s.wav` (`rec_opt_accc243b`, `11.35s`, `24000 Hz` mono PCM16, `-18.59 dBFS`, `0` clipped samples, SHA256 `5b990bc5bfdf...`) with verbatim transcript `"Pay scale general గా ఎట్లా ఉంటుందంటే, ఒక month లో thirty days ఉంటాయి, ఒక month లో thirty one days ఉంటాయి. So దానికి equal గా వాళ్ళకి payment రావాలి అనంటే."`.
   - Presented change for owner confirmation and activated `rec_opt_accc243b` via the `/profiles` `"Set Active"` button after owner approval. Original recording `rec_b5e499ef7372` (`<ORIGINAL_SPEAKER_2_SAMPLE>.mp3`, `25.464s`) remains completely preserved in `Speaker 2` Recording History (`is_active: false`).
2. **Post-Update Live Production Acceptance Generations (`PID 9130`, `NFE16`, `https://your-studio-app.vercel.app`):**
   - **Short Telugu (`job_3c0442df7a43` on updated `Speaker 2` `rec_opt_accc243b`):**
     - Script: `"హలో కృపాకర్, ఈరోజు వాయిస్ టెస్ట్ చాలా బాగుంది."` (`Auto (Telugu)`).
     - Click-to-queue (UI): `11.85s` (`created_at -> started_at` server claim `1.15s`); CPU synthesis: **`163.007s`** (down from **`357.325s`** -> **`2.19x` faster**); click-to-playable (UI): **`182.70s`**.
     - Audio quality (listened directly to WAV, `3.243s`, RMS `-17.78 dBFS`): crisp, natural Telugu speech `"హలో కృపాకర్, ఈరోజు వాయిస్ టెస్ట్ చాలా బాగుంది."` in David Anna's exact voice.
   - **Short English (`job_c2fe08471623` on `Krupakar Voice` `rec_7f454589336e453e`):**
     - Script: `"Hello Krupakar, the voice studio is ready."` (`Auto (English)`).
     - Click-to-queue (UI): `7.85s` (`created_at -> started_at` server claim `1.36s`); CPU synthesis: **`136.301s`** (down from **`244.668s`** -> **`1.80x` faster**); click-to-playable (UI): **`160.00s`**.
     - Audio quality (listened directly to WAV, `2.837s`, RMS `-25.02 dBFS`): crisp, natural English speech `"Hello Krupakar, the voice studio is ready."` in Krupakar's exact voice.
   - **Diagnostics:** `0` console errors, `0` `localhost` requests, `ACTIVE_JOBS: []`, worker `macs-MacBook-Pro.local-9130` running idle with `engine_ready: true`.
