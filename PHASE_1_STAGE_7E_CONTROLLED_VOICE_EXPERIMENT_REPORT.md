# Personal Voice Studio — Phase 1.0 Stage 7E Controlled Voice Similarity Experiment Report
**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Project Owner:** Krupakar  
**Lead Architect:** ChatGPT  
**Implementation Engineer:** Gemini Hydrogen Medium via Antigravity  
**Date:** November 28, 2026  
**Workspace:** `<REPO_ROOT>`  
**Isolated Experiment Script:** `<HOME_DIR>/.gemini/antigravity/brain/63903fcf-1917-42a3-9f84-38f74278e28c/scratch/stage7e_run.py`  
**Status:** **STAGE 7E COMPLETE — STOPPED FOR PROJECT OWNER LISTENING & LEAD ARCHITECT REVIEW**

---

## 1. Stage 7E Reference Excerpt Selection & Verified Transcripts

New natural-cadence, complete-sentence excerpts were sliced non-destructively from the Stage 7A master 24 kHz mono WAVs into `inputs/reference/stage7e/` (preserving all Stage 7A–7C originals and excerpts untouched) and verified by direct audio playback:

### 1.1. English Stage 7E Reference (`inputs/reference/stage7e/english_ref_7e.wav`)
* **Master Window:** `50.20s -> 60.30s` (`10.155s`, `24,000 Hz` mono `PCM_16`)
* **Acoustic Properties:** `rms = 0.06855` (`-23.28 dBFS`), `sil = 33.5%`, `F0_med = 180.3 Hz` (`IQR = 52.4 Hz`), `spec_cent = 2,133 Hz` *(calm narrative register, vs. `202.7 Hz, IQR = 88.8 Hz` animated opening in Stage 7C)*.
* **Verified Spoken Transcript:**  
  `"The season changed, and winter arrived. Andy had plenty of food and warm home, but poor Greg was shivering and starving, cold with nothing to eat."`

### 1.2. Telugu Stage 7E Reference (`inputs/reference/stage7e/telugu_ref_7e.wav`)
* **Master Window:** `36.24s -> 45.47s` (`9.301s`, `24,000 Hz` mono `PCM_16`)
* **Acoustic Properties:** `rms = 0.08235` (`-21.69 dBFS`), `sil = 29.6%`, `F0_med = 210.9 Hz` (`IQR = 73.4 Hz`), `spec_cent = 1,903 Hz` *(higher RMS and lower silence than Stage 7C's `37.0%` silence, `-24.28 dBFS` excerpt)*.
* **Verified Spoken Transcript:**  
  `"మళ్లీ అక్కడి నుండి చూస్తే దూరం నుంచి ఓ నీళ్లు ఉన్నట్టు కనిపిస్తుంది. మళ్లీ దగ్గరికి వెళ్తే అక్కడ వాటర్ లేవు."`

---

## 2. Controlled Experiment Matrix & Fixed Parameters

All four new runs (`B` and `C` for English and Telugu) held every parameter constant except the controlled variables (`Reference` and `cfg_strength`):
* **Fixed Parameters:** `device="cpu"`, `nfe_step=32`, `sway_sampling_coef=-1.0`, `speed=1.0`, `ode_method="euler"`, `use_ema=True`, `mel_spec_type="vocos"`.
* **English Generation Text:** `"Welcome to my personal voice studio. Today I am testing my own voice in English."`
* **Telugu Generation Text:** `"నా వ్యక్తిగత వాయిస్ స్టూడియోకు స్వాగతం. ఈరోజు నేను నా స్వరంతో తెలుగు మాట్లాడుతున్నాను."`

---

## 3. Measured Results & Comparison Against Stage 7C Baseline

### 3.1. English Comparison (Master 61s: `F0_med=196.3Hz`, `IQR=56.8Hz`, `spec_cent=2,145Hz`)

| Metric | Exp A (Stage 7C, `cfg=2.0`) | Exp B (Stage 7E, `cfg=2.0`) | Exp C (Stage 7E, `cfg=1.3`) |
| :--- | :---: | :---: | :---: |
| **Output Path** | `outputs/stage7c/stage7c_personal_en.wav` | `outputs/stage7e/stage7e_en_cfg20.wav` | `outputs/stage7e/stage7e_en_cfg13.wav` |
| **Reference Used** | `english_ref_clean_09s.wav` (`9.045s`) | `english_ref_7e.wav` (`10.155s`) | `english_ref_7e.wav` (`10.155s`) |
| **Duration / Gen Time / RTF** | `7.744s` / `387.82s` / `50.08x` | `5.419s` / `372.09s` / `68.67x` | `5.419s` / `366.99s` / `67.73x` |
| **RMS (dBFS)** | `0.12998` (`-17.72`) | `0.06104` (`-24.29`) | `0.05546` (`-25.12`) |
| **Peak / Clipped (`\|s\|>=0.999`)** | `1.00000` / **`22`** | `0.53928` / **`0`** | `0.54968` / **`0`** |
| **Silence (`< -40 dBFS`)** | `31.8%` | `24.1%` | `25.9%` |
| **F0 Median (IQR)** | `210.4 Hz` (`52.1 Hz`) | `182.0 Hz` (`29.6 Hz`) | `179.3 Hz` (`34.7 Hz`) |
| **Spectral Centroid** | `2,581 Hz` | `2,425 Hz` | `2,414 Hz` |

### 3.2. Telugu Comparison (Master 60s: `F0_med=187.5Hz`, `IQR=61.0Hz`, `spec_cent=1,999Hz`)

| Metric | Exp A (Stage 7C, `cfg=2.0`) | Exp B (Stage 7E, `cfg=2.0`) | Exp C (Stage 7E, `cfg=1.3`) |
| :--- | :---: | :---: | :---: |
| **Output Path** | `outputs/stage7c/stage7c_personal_te.wav` | `outputs/stage7e/stage7e_te_cfg20.wav` | `outputs/stage7e/stage7e_te_cfg13.wav` |
| **Reference Used** | `telugu_ref_12s.wav` (`11.776s`) | `telugu_ref_7e.wav` (`9.301s`) | `telugu_ref_7e.wav` (`9.301s`) |
| **Duration / Gen Time / RTF** | `7.627s` / `454.53s` / `59.60x` | `7.157s` / `386.74s` / `54.03x` | `7.157s` / `398.12s` / `55.62x` |
| **RMS (dBFS)** | `0.06999` (`-23.10`) | `0.09147` (`-20.77`) | `0.08962` (`-20.95`) |
| **Peak / Clipped (`\|s\|>=0.999`)** | `0.58990` / `0` | `0.70776` / `0` | `0.70081` / `0` |
| **Silence (`< -40 dBFS`)** | `30.9%` | `31.5%` | `30.1%` |
| **F0 Median (IQR)** | `196.8 Hz` (`36.3 Hz`) | `205.7 Hz` (`50.3 Hz`) | `196.6 Hz` (`60.0 Hz`) |
| **Spectral Centroid** | `2,299 Hz` | **`2,076 Hz`** | `2,171 Hz` |

### 3.3. Memory Telemetry (Measured)
* Baseline RSS: `489.64 MB` (`4.99 GB` avail) $\to$ After Load: `1,679.85 MB` $\to$ **Peak RSS: `1,740.39 MB`** (`1.70 GiB`) $\to$ Final after `TE_EXP_C_CFG13`: `1,464.62 MB` (`5.09 GB` avail).

---

## 4. Evidence-Based Conclusions

1. **Reference Excerpt Selection (`A -> B`) Drove the Largest Measurable Improvement:**
   * **Clipping Eliminated:** English clipped samples dropped from `22` to `0`.
   * **Spectral Drift Reduced:** Spectral centroid moved closer to the speaker's master baseline in both languages (`2,581 -> 2,425 Hz` in EN; `2,299 -> 2,076 Hz` in TE, within `77 Hz` of the `1,999 Hz` Telugu master centroid).
   * **Register Alignment:** English median F0 shifted from animated `210.4 Hz` to `182.0 Hz`, matching `english_ref_7e.wav` (`180.3 Hz`).
2. **Lowering `cfg_strength` (`2.0 -> 1.3`, `B -> C`) Had Diminishing / Mixed Returns:**
   * In English, `cfg=1.3` produced virtually identical spectral centroid (`2,414 Hz` vs `2,425 Hz`) with slightly lower RMS.
   * In Telugu, `cfg=1.3` increased spectral centroid (`2,076 -> 2,171 Hz`) and auditory inspection noted slightly softer consonant articulation on `"వాయిస్ స్టూడియోకు"` compared to `cfg=2.0`.
3. **Speaker Identity Qualification:** Acoustic proximity does not prove speaker identity; **Project Owner listening evaluation is required** to judge whether Exp B/C achieves acceptable personal voice similarity.

---

## 5. Limitations & Unresolved Issues

1. **Silence Target (`<20%`) Not Met in Continuous Excerpts:** Both 60s recordings contain natural `0.5s–1.4s` inter-sentence pauses, resulting in `29.6%` (TE) and `33.5%` (EN) silence across complete-sentence `9–10s` windows.
2. **CPU Latency:** `54–69x` RTF (`~6.1–6.6` minutes per `5.4–7.2s` sample) at `nfe_step=32`.
3. **Zero-Shot Channel Ceiling:** Original recordings remain `128 kbps` WhatsApp AAC-LC (`mp4a`).

---

## 6. Project Owner Listening Comparison Package

All files are preserved separately for side-by-side listening:

| Role | English Comparison File | Telugu Comparison File |
| :--- | :--- | :--- |
| **Original Master (60s)** | `inputs/reference/working/english_master_24k.wav` | `inputs/reference/working/telugu_master_24k.wav` |
| **Stage 7C Baseline (`cfg=2.0`)** | `outputs/stage7c/stage7c_personal_en.wav` | `outputs/stage7c/stage7c_personal_te.wav` |
| **Stage 7E New Ref (`cfg=2.0`)** | `outputs/stage7e/stage7e_en_cfg20.wav` | `outputs/stage7e/stage7e_te_cfg20.wav` |
| **Stage 7E New Ref (`cfg=1.3`)** | `outputs/stage7e/stage7e_en_cfg13.wav` | `outputs/stage7e/stage7e_te_cfg13.wav` |

---

## 7. Recommended Next Experiment & Integrity Confirmation

* **Recommended Next Step:** After Project Owner listening review of Stage 7E, if Exp B (`cfg=2.0` + calmer/denser excerpts) still lacks sufficient personal voice similarity, evaluate **uncompressed direct-mic 24 kHz+ WAV reference recording** (removing WhatsApp AAC compression) and/or **LoRA fine-tuning** on the 60s master recordings. If Exp B is acceptable, benchmark `nfe_step` (`16` vs `32`) for CPU latency reduction.
* **Integrity Confirmed:** Original `.mp4` SHA256 hashes verified unchanged; Stage 7A–7C files untouched; `.venv` (`89` packages), `/usr/bin/python3` (`3.9.6`), and `src/SPRING_F5` tracked files (`git status -s`: `?? checkpoints/`) unchanged.

---

## STOP CONDITION

Stage 7E controlled experiments are complete and all WAV outputs are preserved. **Stopped and awaiting Project Owner listening evaluation and Lead Architect review.**
