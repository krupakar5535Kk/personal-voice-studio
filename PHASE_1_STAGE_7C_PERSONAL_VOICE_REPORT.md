# Personal Voice Studio — Phase 1.0 Stage 7C Personal Voice Cloning Report
**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Project Owner:** Krupakar  
**Lead Architect:** ChatGPT  
**Implementation Engineer:** Gemini Hydrogen Medium via Antigravity  
**Date:** November 27, 2026  
**Workspace:** `<REPO_ROOT>`  
**Isolated Validation Script:** `<HOME_DIR>/.gemini/antigravity/brain/63903fcf-1917-42a3-9f84-38f74278e28c/scratch/stage7c_run.py`  
**Status:** **STAGE 7C COMPLETE & VERIFIED — STOPPED FOR TECHNICAL REVIEW**

---

## 1. Executive Summary

Both baseline personal voice cloning experiments (English `lang='en'` and Telugu `lang='te'`) executed end-to-end on CPU using the Project Owner's own voice recordings, verified EMA Safetensors weights (`model_170000_ema.safetensors`), and local `Vocos` checkpoint (`vocos-mel-24khz`), with zero Whisper downloads and zero errors.

---

## 2. Reference Excerpts & Generation Inputs

### 2.1. English Experiment (`lang='en'`)
* **Prepared Clean Reference Excerpt:** `inputs/reference/excerpts/english_ref_clean_09s.wav` (sliced from `english_master_24k.wav` at `0.34s -> 9.35s`, `9.045s`, `24,000 Hz`, `1` ch, `PCM_16`, `434,254` bytes; complete sentence boundaries verified by audio playback).
* **Exact Reference Transcript:**  
  `"A busy little ant. Once upon a time, in a forest there lived a busy little ant named Andy."`
* **New Generation Input:**  
  `"Welcome to my personal voice studio. Today I am testing my own voice in English."`

### 2.2. Telugu Experiment (`lang='te'`)
* **Prepared Clean Reference Excerpt:** `inputs/reference/excerpts/telugu_ref_12s.wav` (from `telugu_master_24k.wav` at `11.20s -> 22.91s`, `11.776s`, `24,000 Hz`, `1` ch, `PCM_16`, `565,326` bytes; complete sentence boundaries verified in Stage 7B).
* **Exact Corrected Reference Transcript:**  
  `"నీటి కరువు వచ్చింది. వాగులు కుంటలు ఎండిపోయాయి. ఏనుగుల గుంపు దాహంతో అల్లాడిపోయింది. నీటిని వెతుక్కుంటూ అడవిని వదిలి బయటకు వచ్చాయి."`
* **New Generation Input:**  
  `"నా వ్యక్తిగత వాయిస్ స్టూడియోకు స్వాగతం. ఈరోజు నేను నా స్వరంతో తెలుగు మాట్లాడుతున్నాను."`

---

## 3. Generation Results, Audio Properties & Performance (Measured)

Both samples were generated on `device="cpu"` using validated baseline parameters (`nfe_step=32`, `cfg_strength=2.0`, `sway_sampling_coef=-1.0`, `speed=1.0`, `ode_method="euler"`, `use_ema=True`):

| Metric | English (`lang='en'`) | Telugu (`lang='te'`) |
| :--- | :--- | :--- |
| **Output WAV Path** | `outputs/stage7c/stage7c_personal_en.wav` | `outputs/stage7c/stage7c_personal_te.wav` |
| **File Size** | `371,756` bytes | `366,124` bytes |
| **Format / Sample Rate / Channels** | `WAV PCM_16` / `24,000 Hz` / `1` | `WAV PCM_16` / `24,000 Hz` / `1` |
| **Generated Audio Duration** | `7.744s` | `7.627s` |
| **Wall-Clock Generation Time** | `387.82s` (`6m 27.8s`) | `454.53s` (`7m 34.5s`) |
| **Measured CPU RTF** | **`50.08x`** | **`59.60x`** |
| **RMS Amplitude** | `0.12998` | `0.06999` |
| **Peak Amplitude** | `1.00000` (`0.00 dBFS`) | `0.58990` (`-4.58 dBFS`) |
| **Auditory Inspection (`read_file`)** | Complete, intelligible spoken sentence matching input text; natural cadence. | Complete, intelligible spoken Telugu sentence matching input text; natural cadence. |

*Note:* Final subjective evaluation of personal speaker similarity rests with the Project Owner upon listening to both WAV files.

---

## 4. Model Loading & Memory Measurements

| Checkpoint / Phase | Process RSS | System Available RAM | System Swap Used |
| :--- | :---: | :---: | :---: |
| **Script Baseline** | `489.45 MB` | `5.33 GB` | `4.59 GB` |
| **After `CFM/DiT` (`6.9447s`) + `Vocos` (`0.8492s`)** | `1,686.64 MB` | `5.31 GB` | `5.44 GB` |
| **After English Generation (`387.82s`)** | `1,435.84 MB` | `5.10 GB` | `5.24 GB` |
| **After Telugu Generation (`454.53s`)** | `1,450.75 MB` | `5.54 GB` | `5.26 GB` |

* **Peak Measured RSS:** `1,686.64 MB` (`1.65 GiB`).

---

## 5. Errors, Limitations & Workarounds

1. **Runtime Errors:** None (`exit code 0`).
2. **Non-Invasive In-Memory Shims (Isolated to `stage7c_run.py`):** Same Stage 6 in-memory shims (`f5_tts.model.trainer`, `matplotlib`, `torch.xpu`, and `utils_infer.transcribe` guard) were used so production source files and `.venv` remained untouched.
3. **CPU Latency Limitation:** Baseline `nfe_step=32` on CPU yields `50.08x` RTF (English) and `59.60x` RTF (Telugu), taking `~6.5–7.6` minutes for `~7.7s` of generated audio. Optimization (e.g., `nfe_step` tuning) was intentionally deferred per Stage 7C baseline rules.
4. **English Peak Amplitude (`1.00000`):** `stage7c_personal_en.wav` reaches `1.00000` peak amplitude (full scale); subjective listening shows no audible distortion, though headroom limiting/normalization can be evaluated in a later stage.

---

## 6. Environment & Original Recording Integrity

* **Original Recordings Unchanged (SHA256 Verified):**
  * `inputs/reference/english_original.mp4`: `d445331fb15c47d1a3b55baeeb5e0c4fcd9613847ec8396854c10c747640e66f` (**Match: `True`**)
  * `inputs/reference/telugu_original.mp4`: `19b314a4cebaf4d89afcfedcfc36fb73e61d2f09dd6a23ab4fc0d0a2a4e15857` (**Match: `True`**)
* **Existing Outputs Preserved:** `outputs/stage6/` untouched.
* **Dependencies & Source Code:** `.venv` remains at `89` `pip freeze` entries, `/usr/bin/python3` remains `3.9.6`, and `git -C src/SPRING_F5 status -s` shows only `?? checkpoints/`.

---

## STOP CONDITION

Stage 7C personal voice cloning baseline experiments are complete. **Stopped after generating both samples.**  
Awaiting Project Owner listening verification and Lead Architect technical review.
