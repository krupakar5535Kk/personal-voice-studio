# Experiment Comparison — Phase 1 & Phase 2 (`Krupakar Voice`)

**Format:** `24000 Hz`, `1 ch` (Mono), `PCM_16` WAV  
**Seed:** `42` across all Phase 2 runs (`run_phase2_experiments.py`)

---

## 1. Telugu Conversational Comparison (`నువ్వు ఎక్కడికి పోతున్నావు?\n\nనేను ఇక్కడికి వెళ్లి వస్తా.`)

| Experiment ID | Reference | Settings | Gen Time (s) | Duration (s) | Mean Pause (s) | Onset Rate (Hz) | Voiced RMS Std (dB) | F0 Mean / Std (Hz) | F0 Range / IQR (st) |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `baseline_spring_f5` (Phase 1) | `english_ref_7e.wav` | `cfg=2.0`, `sway=-1.0`, `speed=1.0` | `249.37` | `3.723` | `0.469` | `9.60` | `3.02` | `174.58 / 14.44` | `4.90 / 1.80` |
| `experimental_spring_f5` (Phase 1) | `telugu_ref_7e.wav` | `cfg=2.15`, `sway=-1.0`, `speed=1.03/0.97`, `320ms` | `412.84` | `4.789` | `0.496` | `7.18` | `5.47` | `216.55 / 33.44` | `9.60 / 3.40` |
| `te_v1_phase1_seeded` (Phase 2) | `telugu_ref_7e.wav` | `cfg=2.15`, `sway=-1.0`, `speed=1.03/0.97`, `320ms` | `4804.1`* | `4.789` | `1.099` | `9.29` | `5.33` | `216.71 / 35.00` | `9.16 / 5.03` |
| **`te_v2_tight_turn_pause`** (Phase 2) | `telugu_ref_7e.wav` | `cfg=2.15`, `sway=-1.0`, `speed=1.03/0.97`, `220ms` + trim | `4804.1`* | `3.011` | **`0.288`** | `8.89` | `5.35` | `216.95 / 34.94` | `9.15 / 4.90` |
| `te_v3_relaxed_cfg_1_75` (Phase 2) | `telugu_ref_7e.wav` | **`cfg=1.75`**, `sway=-1.0`, `speed=1.03/0.97`, `220ms` + trim | `493.17` | `3.011` | `0.288` | `8.93` | `5.30` | `218.81 / 35.69` | `9.36 / 4.98` |
| **`te_v4_sway_neg0_5`** (Phase 2) | `telugu_ref_7e.wav` | `cfg=2.15`, **`sway=-0.5`**, `speed=1.03/0.97`, `220ms` + trim | `423.70` | `3.246` | **`0.277`** | `8.59` | **`5.57`** | `216.10 / 34.03` | `9.05 / 4.60` |

*\*Includes macOS sleep wall-clock time during `te_v1` turn 1; active CPU synthesis per turn was ~`200–250s`.*

---

## 2. English Conversational Comparison (`Where are you going?\n\nI will just go here and come right back.`)

| Experiment ID | Reference | Settings | Gen Time (s) | Duration (s) | Mean Pause (s) | Onset Rate (Hz) | Voiced RMS Std (dB) | F0 Mean / Std (Hz) | F0 Range / IQR (st) |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`en_v0_baseline`** (Phase 2) | `english_ref_7e.wav` | `cfg=2.0`, `sway=-1.0`, `speed=1.0` | `308.22` | `4.128` | `0.614` | `6.35` | `4.94` | `182.04 / 18.26` | **`5.88 / 2.30`** |
| `en_v1_turn_planned_tight` (Phase 2) | `english_ref_7e.wav` | `cfg=2.15`, `sway=-1.0`, `speed=1.03/0.97`, `220ms` + trim | `587.89` | `4.214` | `0.473` | `5.83` | `4.83` | `183.94 / 14.46` | `4.42 / 1.30` |
