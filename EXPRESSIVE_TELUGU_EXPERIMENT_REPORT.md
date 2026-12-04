# Expressive Telugu R&D — Stage C & D: Experiment Report

**Test Script (Conversational Pair):**
```text
నువ్వు ఎక్కడికి పోతున్నావు?

నేను ఇక్కడికి వెళ్లి వస్తా.
```

**Speaker Identity:** `Krupakar Voice` (`vp_7b986bdd8d5840f7`) for both Baseline and Experimental runs.  
*(Note: `ElevenLabs_2026-11-17T17_26_46_Speaker 2_ivc_s50_sim100_v4.mp3` is a different speaker (`Speaker 2`) and different script, so it is excluded from direct matched-script scoring.)*

---

## 1. Experimental Pipeline (`experiments/expressive_telugu/`)

- [text_and_prosody.py](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/expressive_telugu/text_and_prosody.py):
  - `normalize_telugu_text()`: maps unsupported symbols (`—`, `…`, `।`) cleanly and strips OOV chars that collapse to space (`0`) in `vocab.txt`.
  - `plan_conversational_prosody()`: splits conversational turns, classifies `question_wh` (`speed=1.03`, `cfg_strength=2.15`, `pause_after_ms=320`) vs `statement_reply` (`speed=0.97`, `cfg_strength=2.15`, `pause_after_ms=0`), and prevents `<10`-char `local_speed=0.3` slowdown.
- [run_experiment.py](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/expressive_telugu/run_experiment.py):
  - **Baseline (`baseline_spring_f5.wav`):** Production Stage 7F call with active `rec_7f454589336e453e_english_ref_7e.wav`, raw two-line text, `cfg=2.0`, `speed=1.0`, `nfe=32`.
  - **Experimental (`experimental_spring_f5.wav`):** Same speaker's Telugu reference `rec_937780861116485a_telugu_ref_7e.wav` + turn planner + `12 ms` edge fades + `320 ms` turn pause.

---

## 2. Controlled Comparison Results (`comparison_metrics.json`)

| Metric | Baseline (`baseline_spring_f5.wav`) | Experimental (`experimental_spring_f5.wav`) | Krupakar Natural TE Ref (`telugu_ref_7e.wav`) |
| :--- | :---: | :---: | :---: |
| Total Duration (s) | `3.723` | `4.789` | `9.301` |
| Speech / Silence (s) | `2.187 / 1.536` | `2.784 / 2.005` | `6.635 / 2.667` |
| Onset Rate (peaks/speech-s) | `9.60` (compressed/rushed) | **`7.18`** (natural Telugu pace) | `7.08` |
| Voiced RMS Std (dB) | `3.02` (`-29.31 dBFS`) | **`5.47`** (`-21.12 dBFS`) | `4.47` |
| F0 Mean / Median (Hz) | `174.58 / 173.03` | `216.55 / 221.17` | `222.85 / 226.34` |
| F0 Std (Hz) | `14.44` | **`33.44`** | `37.49` |
| F0 Range P5–P95 (st) | `4.9` | **`9.6`** | `10.4` |
| F0 IQR (st) | `1.8` | **`3.4`** | `4.4` |
| CPU Inference Time (s) | `249.37` | `412.84` (2 turns) | — |

---

## 3. Honest Assessment & Limitations

- **What improved measurably:** Switching from cross-lingual English reference conditioning to `Krupakar`'s own Telugu reference + turn planning eliminated the `9.60 Hz` compressed speaking rate (restoring `7.18 Hz`), doubled pitch range (`4.9 st` → `9.6 st`), and increased loudness dynamics (`3.02 dB` → `5.47 dB`).
- **What numerical metrics cannot guarantee:** Higher F0 variance does not automatically prove natural conversational question intonation; listening evaluation of [baseline_spring_f5.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/expressive_telugu/outputs/baseline_spring_f5.wav) vs [experimental_spring_f5.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/expressive_telugu/outputs/experimental_spring_f5.wav) is required to judge perceptual naturalness.
- **Model ceiling:** Because `SPRING_F5` has no explicit question-intonation or emphasis conditioning token, any rise at the end of `నువ్వు ఎక్కడికి పోతున్నావు?` depends entirely on what the model learned from `?` punctuation and the reference clip's own cadence.

---

## 4. Exact Reproduction Command

*(Run only when the production worker is idle; pauses `com.pvs.cloud-worker` to respect the single-model 16 GB RAM lock and restarts it immediately after.)*

```bash
cd "<REPO_ROOT>"
launchctl bootout gui/$(id -u)/com.pvs.cloud-worker 2>/dev/null || true
sleep 2
PATH="/opt/homebrew/bin:/usr/local/bin:$PATH" .venv/bin/python experiments/expressive_telugu/run_experiment.py
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.pvs.cloud-worker.plist
```
