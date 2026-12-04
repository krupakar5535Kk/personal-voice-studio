# Personal Voice Studio — Phase 1.0 Stage 7A Personal Voice Reference Preparation Report
**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Project Owner:** Krupakar  
**Lead Architect:** ChatGPT  
**Implementation Engineer:** Gemini Hydrogen Medium via Antigravity  
**Date:** November 27, 2026  
**Workspace:** `<REPO_ROOT>`  
**Status:** **STAGE 7A COMPLETE — AWAITING TRANSCRIPTS FROM PROJECT OWNER & TECHNICAL REVIEW**

---

## 1. Original Recording Integrity & Preservation

Both owner-supplied voice recordings were copied (not moved or modified) into `inputs/reference/` and verified byte-for-byte against the source files in `~/Downloads/`:

| Language | Source File (`~/Downloads/`) | Workspace Copy | Size (Bytes) | Verified SHA256 |
| :--- | :--- | :--- | :---: | :--- |
| **English** | `<PRIVATE_ENGLISH_RECORDING>.mp4` | `inputs/reference/english_original.mp4` | `998,942` | `d445331fb15c47d1a3b55baeeb5e0c4fcd9613847ec8396854c10c747640e66f` |
| **Telugu** | `<PRIVATE_TELUGU_RECORDING>.mp4` | `inputs/reference/telugu_original.mp4` | `984,735` | `19b314a4cebaf4d89afcfedcfc36fb73e61d2f09dd6a23ab4fc0d0a2a4e15857` |

* **Preservation Verified:** Post-processing SHA256 re-checks confirmed both `inputs/reference/english_original.mp4` and `inputs/reference/telugu_original.mp4` remain completely unchanged.

---

## 2. Original Stream Properties (`ffprobe`)

| Property | `english_original.mp4` | `telugu_original.mp4` |
| :--- | :---: | :---: |
| **Container** | `mov,mp4,m4a,3gp,3g2,mj2` | `mov,mp4,m4a,3gp,3g2,mj2` |
| **Audio Codec** | `aac` (LC, `mp4a`) | `aac` (LC, `mp4a`) |
| **Sample Rate** | `48,000 Hz` | `48,000 Hz` |
| **Channels** | `2` (`stereo`) | `2` (`stereo`) |
| **Sample Format / Bitrate** | `fltp` / `128,017 bps` | `fltp` / `128,011 bps` |
| **Duration** | `61.461s` (`61.461333s`) | `60.587s` (`60.586667s`) |

---

## 3. Master Working Copies (`24 kHz Mono PCM_16 WAV`) & Acoustic Quality

Non-destructive working copies were converted via `ffmpeg -vn -ac 1 -ar 24000 -c:a pcm_s16le` (zero dynamic compression, noise gating, or destructive normalization) and preserved separately from shorter inference excerpts:

| Metric | `inputs/reference/working/english_master_24k.wav` | `inputs/reference/working/telugu_master_24k.wav` |
| :--- | :---: | :---: |
| **Format / Subtype** | `WAV` / `PCM_16` (`16-bit`) | `WAV` / `PCM_16` (`16-bit`) |
| **Sample Rate / Channels** | `24,000 Hz` / `1` (`mono`) | `24,000 Hz` / `1` (`mono`) |
| **Duration** | `61.461s` | `60.587s` |
| **Peak Amplitude** | `1.00000` (`0.00 dBFS`) | `0.99109` (`-0.08 dBFS`) |
| **Overall RMS** | `0.08785` (`-21.13 dBFS`) | `0.08182` (`-21.74 dBFS`) |
| **Clipped Samples (`\|s\| >= 32767`)** | `0` | `0` |
| **DC Offset** | `-0.000001` | `-0.000014` |
| **Noise Floor (P10, 50 ms frames)** | `-55.41 dBFS` | `-54.95 dBFS` |
| **Active Speech (P90, 50 ms frames)** | `-17.04 dBFS` | `-17.69 dBFS` |
| **Estimated SNR (`P90 - P10`)** | **`38.38 dB`** | **`37.26 dB`** |
| **Detected Speech Segments (`-40 dBFS`, `350 ms`)** | `28` segments | `30` segments |

* **Quality Assessment:** Both master recordings are clean, high-SNR (`~37–38 dB`) recordings with `0` clipped samples and balanced `-21 dBFS` average loudness, suitable for `SPRING_F5` conditioning without filtering or denoising.

---

## 4. Offline Transcription Availability & Transcript Status

* **`.venv` Inspection:** Checked installed packages in `.venv` (`openai-whisper`, `faster-whisper`, `whisper`, `vosk`, `speechrecognition`, `pocketsphinx`, `funasr`, `nemo-toolkit`, `wav2vec2`): **`[]` (none installed)**.
* **System CLI Check:** `whisper`, `whisper-cli`, and `whisper-cpp` were **not found**.
* **Result:** No suitable offline transcription engine is installed in the project environment. Per Stage 7A rules, no ASR packages were installed, no Whisper models were downloaded, and **no spoken words were guessed or invented**.
* **Transcript Status:** **PENDING PROJECT OWNER INPUT.** Exact verbatim transcripts are required for the selected reference excerpts before Stage 7B inference can proceed.

---

## 5. Proposed Reference Excerpts & 8s / 10s / 12s Comparison Plan

To avoid `utils_infer.py:348`'s automatic 12-second clipping behavior and enable controlled Stage 7B comparison, non-destructive excerpts were sliced cleanly at natural pause boundaries from the 24 kHz mono master WAVs into `inputs/reference/excerpts/` (strictly $\le 12.0\text{s}$):

### 5.1. English Comparison Candidates (`english_master_24k.wav`)

| Tier | Excerpt Path | Timestamp Window | Exact Duration | File Size | Speech Segments Included |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **~8s** | `inputs/reference/excerpts/english_ref_08s.wav` | `6.50s -> 14.56s` | `8.107s` | `389,198` B | Segments `[02]..[04]` |
| **~10s** | `inputs/reference/excerpts/english_ref_10s.wav` | `45.83s -> 56.08s` | `10.325s` | `495,694` B | Segments `[23]..[25]` |
| **~12s** | `inputs/reference/excerpts/english_ref_12s.wav` | `0.34s -> 11.86s` | `11.520s` | `553,038` B | Segments `[00]..[03]` |

### 5.2. Telugu Comparison Candidates (`telugu_master_24k.wav`)

| Tier | Excerpt Path | Timestamp Window | Exact Duration | File Size | Speech Segments Included |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **~8s** | `inputs/reference/excerpts/telugu_ref_08s.wav` | `11.20s -> 18.98s` | `7.851s` | `376,910` B | Segments `[05]..[08]` |
| **~10s** | `inputs/reference/excerpts/telugu_ref_10s.wav` | `36.24s -> 45.47s` | `9.301s` | `446,542` B | Segments `[18]..[22]` |
| **~12s** | `inputs/reference/excerpts/telugu_ref_12s.wav` | `11.20s -> 22.91s` | `11.776s` | `565,326` B | Segments `[05]..[10]` |

### 5.3. Required Next Input from Project Owner
To run the Stage 7B 8s vs. 10s vs. 12s personal voice comparison without Whisper, please provide the exact spoken transcript for:
1. `english_ref_08s.wav` (`6.50s–14.56s`), `english_ref_10s.wav` (`45.83s–56.08s`), and `english_ref_12s.wav` (`0.34s–11.86s`) — or the full `english_master_24k.wav` transcript so we can match the exact words.
2. `telugu_ref_08s.wav` (`11.20s–18.98s`), `telugu_ref_10s.wav` (`36.24s–45.47s`), and `telugu_ref_12s.wav` (`11.20s–22.91s`) — or the full `telugu_master_24k.wav` transcript in Telugu script.

---

## 6. Environment & Safeguard Confirmations

* **`.venv` & `requirements.txt`:** Unchanged (`89` `pip freeze` entries).
* **System Python:** `/usr/bin/python3 --version` remains `Python 3.9.6`.
* **`src/SPRING_F5`:** Tracked source files unchanged (`git status -s` shows only `?? checkpoints/`).
* **Prohibitions Verified:** Zero Whisper/model downloads, zero dependency changes, zero inference or audio generation executed, and original `.mp4` recordings preserved unchanged.

---

## STOP CONDITION

Stage 7A personal voice reference preparation is complete. **Stopped prior to personal voice inference.**  
Awaiting accurate transcripts from the Project Owner and technical review.
