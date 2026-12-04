# Phase 2 Expressive Speech R&D — Consolidated Report

**Project:** Personal Voice Studio  
**Date:** 2026-12-01  
**Voice Profile Tested:** `Krupakar Voice` (`vp_7b986bdd8d5840f7`, `consent_confirmed=true`)  
**Brother Profile Status:** Pending (no brother profile, reference audio, or explicit consent record exists; zero generation attempted).

---

## 1. What Was Tested

Under a fixed deterministic seed (`seed=42`) and isolated under `experiments/expressive_telugu/`, **6 controlled Phase 2 experiments** (4 Telugu + 2 English) were executed and compared against the Phase 1 baseline (`baseline_spring_f5.wav`):

- **Telugu (`నువ్వు ఎక్కడికి పోతున్నావు?\n\nనేను ఇక్కడికి వెళ్లి వస్తా.`):**
  - `te_v1_phase1_seeded`: Phase 1 reference setup (`telugu_ref_7e.wav`, `cfg=2.15`, `sway=-1.0`, `speed=1.03/0.97`, `320 ms` raw pause).
  - `te_v2_tight_turn_pause`: Same synthesis with excess edge-silence trimmed (`top_db=36`, `45 ms` pad) + `220 ms` conversational turn pause + `12 ms` fades.
  - `te_v3_relaxed_cfg_1_75`: Lowered `cfg_strength=1.75` with tight turn pause.
  - `te_v4_sway_neg0_5`: Adjusted `sway_sampling_coef=-0.5` with `cfg=2.15` and tight turn pause.
- **English (`Where are you going?\n\nI will just go here and come right back.`):**
  - `en_v0_baseline`: Single raw Stage 7F call (`english_ref_7e.wav`, `cfg=2.0`, `sway=-1.0`, `speed=1.0`).
  - `en_v1_turn_planned_tight`: Conversational turn planning + tight `220 ms` turn pause + `cfg=2.15`, `speed=1.03/0.97`.

---

## 2. What Improved & What Did Not Improve

- **What Improved:**
  - **Conversational Turn Pacing (Telugu & English):** Edge-silence trimming + `220 ms` turn pause (`te_v2`, `te_v3`, `te_v4`) eliminated the unnatural `1.099s` dead gap in `te_v1`, tightening turn pauses to `0.277–0.288s`.
  - **Telugu Pitch & Emphasis Dynamics:** Conditioning on `Krupakar`'s Telugu reference (`telugu_ref_7e.wav`) preserved `9.05–9.36 st` F0 range (`4.60–5.03 st` IQR) and `5.30–5.57 dB` voiced RMS std—nearly double the baseline (`4.9 st` range, `1.8 st` IQR, `3.02 dB` RMS std).
- **What Did Not Improve:**
  - **English Pitch Expressivity with `cfg=2.15`:** In English, raising `cfg_strength` to `2.15` (`en_v1`) tightened the turn pause (`0.267s` vs `1.056s`) **but** narrowed F0 dispersion (`4.42 st` range / `1.3 st` IQR vs `5.88 st` / `2.3 st` in `en_v0_baseline`) because `english_ref_7e.wav` is a flat declarative clip (`1.9 st` IQR). Higher CFG copied that flatness more strictly.
  - **Explicit Question Rising Intonation:** Phrase-final F0 slopes on the Telugu question+reply remained negative (`-1.7` to `-3.5 st`) across all `SPRING_F5` runs because `SPRING_F5` has no explicit F0/question-intonation control head.

---

## 3. Recommended Configuration & First-Listen Order

- **Best Telugu Configuration:** **`te_v2_tight_turn_pause`** (or **`te_v4_sway_neg0_5`** for slightly higher loudness dynamics `5.57 dB` and `8.59 Hz` onset pace): same-language Telugu reference + turn splitting + edge-silence trimming (`45 ms` pad, `12 ms` fade) + `220 ms` turn pause + `speed=[1.03, 0.97]`.
- **Best English Configuration:** **`en_v0_baseline`** for pitch naturalness (or `en_v1` settings with `cfg_strength=1.85–2.0` + an expressive conversational English reference clip rather than `english_ref_7e.wav`).
- **Recommended Listening Order:**
  1. [te_v2_tight_turn_pause.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/expressive_telugu/outputs/phase2/telugu/te_v2_tight_turn_pause.wav) vs [te_v1_phase1_seeded.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/expressive_telugu/outputs/phase2/telugu/te_v1_phase1_seeded.wav) vs [baseline_spring_f5.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/expressive_telugu/outputs/baseline_spring_f5.wav)
  2. [te_v4_sway_neg0_5.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/expressive_telugu/outputs/phase2/telugu/te_v4_sway_neg0_5.wav) & [te_v3_relaxed_cfg_1_75.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/expressive_telugu/outputs/phase2/telugu/te_v3_relaxed_cfg_1_75.wav)
  3. [en_v0_baseline.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/expressive_telugu/outputs/phase2/english/en_v0_baseline.wav) vs [en_v1_turn_planned_tight.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/expressive_telugu/outputs/phase2/english/en_v1_turn_planned_tight.wav)

---

## 4. Remaining Limitations & Blockers

1. **Brother Voice Profile:** Blocked pending explicit consent and brother reference recording upload.
2. **Model Ceiling (`SPRING_F5`):** Cannot synthesize explicit rising question contours or word-level stress tags independently of the reference recording.
3. **Production Status:** Frozen Stage 7F settings, `backend/`, `src/SPRING_F5/`, `frontend/`, and Supabase remain completely unchanged pending Project Owner and Lead Architect review.
