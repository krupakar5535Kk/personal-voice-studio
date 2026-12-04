# Personal Voice Studio — Phase 1.0 Stage 10 Audio Quality & Reference Inspection Report

**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Date:** November 28, 2026  

---

## 1. Generated Output Technical Validation (`ffprobe` + Backend Mastering)

All generated audio artifacts from the Stage 10 real-CPU acceptance tests were verified with `ffprobe` and live browser `<audio>` playback (`HTTP 206 Partial Content`):

| Job ID | Format | Codec / Sample Rate / Channels | Duration | File Size | RMS / Peak | SRT Verification |
|---|---|---|---:|---:|---|---|
| `job_cd5762ceebfc4739` (EN) | WAV | `pcm_s16le`, `24,000 Hz`, `1` (mono) | `2.699s` | `129,580 B` | `-26.70 dBFS` / `0.332` | `00:00:00,000 --> 00:00:02,699` (1 entry, segment-level) |
| `job_cd5762ceebfc4739` (EN) | MP3 | `mp3`, `24,000 Hz`, `1` (mono), `160 kbps` nominal | `2.699s` | `55,724 B` | — | Matches WAV duration exactly |
| `job_60b41bccb3c94625` (TE) | WAV | `pcm_s16le`, `24,000 Hz`, `1` (mono) | `2.741s` | `131,628 B` | `-18.18 dBFS` / `0.880` | `00:00:00,000 --> 00:00:02,741` (Telugu Unicode preserved) |
| `job_60b41bccb3c94625` (TE) | MP3 | `mp3`, `24,000 Hz`, `1` (mono), `160 kbps` nominal | `2.741s` | `56,684 B` | — | Matches WAV duration exactly |
| `job_4c6ff17221194e97` (Mixed 3-sec) | WAV | `pcm_s16le`, `24,000 Hz`, `1` (mono) | `6.737s` | `323,436 B` | `-20.43 dBFS` / `0.812` | 3 entries with exact `350 ms` pauses (`1.984 + 0.35 + 2.571 + 0.35 + 1.483 = 6.738s`) |
| `job_4c6ff17221194e97` (Mixed 3-sec) | MP3 | `mp3`, `24,000 Hz`, `1` (mono), `160 kbps` nominal | `6.737s` | `136,364 B` | — | Matches WAV duration exactly |

*Note on SRT timing:* Subtitles use exact measured segment WAV durations plus configured inter-segment pauses (`pause_ms`); word-level forced alignment is not implemented or claimed.
*Note on subjective quality:* Objective checks confirm zero clipping (`peak < 0.95`), valid headers, and exact durations; **Project Owner listening approval is still required** to evaluate voice similarity and Telugu/mixed-script pronunciation naturalness.

---

## 2. Brother Voice Reference Recording Inspection (`PENDING`)

* **Source File:** `<DOWNLOADS_DIR>/<PRIVATE_WHATSAPP_RECORDING>.ogg`
* **Preserved Copy:** [brother_original.ogg](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/inputs/reference/brother_original.ogg) (`128,442` B, `ogg` / `opus`, `48,000 Hz`, mono, `17.66 kbps`, `58.187s`)
* **SHA256 Match:** `e84106b087f5f949db033ff0bab3c9379e522d128c9649c9d9a02912ae7c9ce1` (**Exact Match**)
* **Prepared Inspection Master:** [brother_master_24k.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/inputs/reference/working/brother_master_24k.wav) (`24,000 Hz` mono `PCM_16`, `58.173s`)
* **Acoustic Inspection:**
  * RMS: `0.11576` (`-18.73 dBFS`)
  * Peak: `1.00000` (`0.00 dBFS`) with **`911` clipped samples (`|s| >= 0.999`)** across the 58s master
  * Silence (`< -40 dBFS`, 25ms frames): `28.4%`
  * Noise Floor (`P10` frame RMS): `-95.17 dBFS` (very quiet background)
* **Recommendation Before Profile Activation:** Once the Brother's exact spoken transcript and explicit consent are provided, slice an unclipped `8–12s` complete-sentence excerpt from `brother_master_24k.wav` (avoiding the `911` clipped peaks) before uploading to `Brother Voice`.
