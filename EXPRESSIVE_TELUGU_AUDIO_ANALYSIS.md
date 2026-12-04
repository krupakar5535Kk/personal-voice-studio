# Expressive Telugu R&D — Stage B: Objective Audio Analysis

**Analyzed Files:**
1. **Current `SPRING_F5` Output (`Krupakar Voice`):** `<DOWNLOADS_DIR>/job_279085dcc1a9.wav`
2. **ElevenLabs Comparison (`Speaker 2` — distinct speaker):** `<DOWNLOADS_DIR>/ElevenLabs_2026-11-17T17_26_46_Speaker 2_ivc_s50_sim100_v4.mp3`
3. **Active Reference Used by `job_279085dcc1a9` (`Krupakar Voice` English):** `rec_7f454589336e453e_english_ref_7e.wav`
4. **Unused Telugu Reference (`Krupakar Voice` Telugu):** `rec_937780861116485a_telugu_ref_7e.wav`

> **Speaker Identity Note:** `job_279085dcc1a9.wav` uses `Krupakar Voice`, whereas the ElevenLabs recording is `Speaker 2` (a different speaker). Cross-file comparisons below evaluate **prosody, pitch dynamics, pacing, and phrasing** only—never speaker similarity.

---

## 1. Acoustic & Prosody Measurements (`analyze_audio.py`)

| Metric | `job_279085dcc1a9.wav` (`SPRING_F5` + EN ref) | `Speaker 2` (ElevenLabs) | `english_ref_7e.wav` (`Krupakar` EN ref) | `telugu_ref_7e.wav` (`Krupakar` TE ref) |
| :--- | :---: | :---: | :---: | :---: |
| Duration (s) | `14.28` | `17.87` | `10.16` | `9.30` |
| Speech / Silence (s) | `11.33 / 2.96` (`79.3%`) | `13.09 / 4.78` (`73.2%`) | `6.96 / 3.20` (`68.5%`) | `6.64 / 2.67` (`71.3%`) |
| Mean Pause (s) | `0.318` | `0.346` | `0.667` | `0.461` |
| Onset Rate (peaks/speech-s) | `7.95` | `6.72` | `6.76` | `7.08` |
| Voiced RMS Std (dB) | `4.38` | `5.01` | `4.29` | `4.47` |
| F0 Mean / Median (Hz) | `193.15 / 188.15` | `177.35 / 172.53` | `194.83 / 191.43` | `222.85 / 226.34` |
| F0 Std (Hz) | `22.91` | `37.98` | `19.98` | `37.49` |
| F0 Range P5–P95 (semitones) | `6.5` | `12.3` | `6.0` | `10.4` |
| F0 IQR (semitones) | `2.6` | `5.0` | `1.9` | `4.4` |
| Phrase-Final Slopes (st) | `[-2.4, -2.3, -0.8, -1.3, -2.75]` | `[+0.15, -7.4, +3.6, +5.4, -0.25, -0.4, -3.15, +1.2]` | `[-3.2, -0.2, -0.05, -2.55]` | `[-1.2, -0.4, -4.6, -1.65, -2.0]` |

---

## 2. Key Weaknesses Identified

1. **Cross-Lingual Prosody Lock-In:** `job_279085dcc1a9.wav` closely mirrors `english_ref_7e.wav`'s narrow F0 dispersion (`std 22.91 Hz` vs `19.98 Hz`, `IQR 2.6 st` vs `1.9 st`), even though `Krupakar`'s own Telugu recording (`telugu_ref_7e.wav`) naturally exhibits nearly 2× wider pitch range (`10.4 st`, `IQR 4.4 st`, `std 37.49 Hz`).
2. **Monotonic Falling Phrase Endings:** Every measured phrase in `job_279085dcc1a9.wav` ends with a downward pitch slope (`-0.8` to `-2.75 st`), whereas natural conversational delivery in the ElevenLabs reference uses **bidirectional** contours (`+3.6` and `+5.4 st` rises alongside `-7.4` and `-3.15 st` falls).
3. **Compressed Speaking Rate:** `job_279085dcc1a9.wav` has a higher onset rate (`7.95 Hz`) and higher speech density (`79.3%`) than both `telugu_ref_7e.wav` (`7.08 Hz`) and ElevenLabs (`6.72 Hz`), caused by `SPRING_F5`'s English-to-Telugu character-length duration formula.
4. **Flatter Loudness Dynamics:** Voiced RMS variation is `4.38 dB` on `job_279085dcc1a9.wav` vs `5.01 dB` on ElevenLabs, reflecting weaker word-level emphasis.
