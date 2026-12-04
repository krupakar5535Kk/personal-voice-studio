# Current Model Baseline (`SPRING_F5` + `Vocos` on NFE16)

This document summarizes the verified architecture, runtime parameters, measured performance, and known limitations of the current Personal Voice Studio engine.

---

## 1. Model & Vocoder Stack

- **Acoustic Model:** `SPRINGLab/SPRING_F5` (`F5-TTS` Diffusion Transformer / Conditional Flow Matching) loaded from `src/SPRING_F5/checkpoints/model_170000_ema.safetensors` (~330M parameters, Apache-2.0).
  - DiT backbone: `dim=1024`, `depth=22`, `heads=16`, `ff_mult=2`, `text_dim=512`, `conv_layers=4`, `text_mask_padding=True`.
  - Character vocabulary (`vocab.txt`): `3,413` tokens including ASCII letters (`57`), Telugu (`70` codepoints), Devanagari (`112`), and Tamil (`49`).
  - Weight mode: EMA weights (`use_ema=True`).
- **Vocoder:** Local `charactr/vocos-mel-24khz` (`Vocos` inverse mel-spectrogram vocoder, `n_mel_channels=100`, `hop_length=256`, `n_fft=1024`, `win_length=1024`, output `24,000 Hz` mono `PCM_16`).
- **Offline Compatibility Shims (`backend/app/services/voice_engine.py`):** In-memory stubs for training-only `f5_tts.model.trainer`, `matplotlib`, and missing PyTorch `torch.xpu` attributes; automatic Whisper transcription is hard-disabled so missing/unpaired audio can never trigger hidden model downloads.

---

## 2. Production Parameters (`backend/app/config.py`)

| Parameter | Current Value | Backup (`NFE32`) |
|---|---|---|
| `device` | `"cpu"` | `"cpu"` |
| `nfe_step` | `16` | `32` (saved in `experiments/performance_optimization/config_backup_nfe32.py`) |
| `cfg_strength` | `2.0` | `2.0` |
| `sway_sampling_coef` | `-1.0` | `-1.0` |
| `speed` | `1.0` | `1.0` |
| `ode_method` | `"euler"` | `"euler"` |
| `torch_threads` | `6` | `6` |

---

## 3. Reference Conditioning & Text Pipeline

1. **Reference Prompt Conditioning:**
   - `utils_infer.preprocess_ref_audio_text` accepts reference audio up to `~12s` (longer files are trimmed automatically at silence boundaries or `12,000 ms`) paired with an exact verbatim `reference_transcript`.
   - `SPRING_F5` estimates target output length proportionally from `(ref_audio_len / len(ref_text)) * len(gen_text)` and performs in-context monotonic attention alignment across `[ref_mel | gen_noise]`.
   - **Verified Failure Mode (`job_6e172b8e9a21`):** Pairing an `11.075s` audio clip with a mismatched `56`-char transcript caused incorrect speaking-rate scaling (`8.917s` output for a 6-word sentence) and unintelligible pseudo-Dravidian gibberish (`357.3s` CPU). Replacing with a matching `11.35s` clip (`david_opt_0_11s.wav`, exact transcript) resolved intelligibility completely and reduced synthesis to `130.9s` idle (`163.0s` live).
2. **Pre-Inference Language Validation & Normalization (`backend/app/services/text_service.py`):**
   - Rejects unsupported scripts (Hindi/Devanagari, Tamil, Kannada, Malayalam, etc.) before inference so `vocab.txt` cannot silently synthesize unintended Indian languages.
   - Rejects uncertain inputs with zero Telugu or English letters.
   - Expands Telugu native numerals (`౦–౯`), thousand-separated numbers (`20,000`), and decimals (`25.5`) using `indic_numtowords` strictly in the authoritative job language (`en` or `te`).
   - Strips OOV punctuation (`—`, `–`, `…`) cleanly and pads `< 10` char inputs to avoid `utils_infer.py`'s `local_speed=0.3` slowdown trap.

---

## 4. Measured Hardware & Latency Baseline (`Intel Core i7-9750H`, `16 GB RAM`, macOS)

- **GPU / MPS Status:** Not supported on PyTorch 2.2.2 Intel macOS (AMD Radeon Pro 5300M unsupported by PyTorch MPS). All inference runs CPU-only.
- **Startup / Cold Model Load:** `12.9s – 21.9s` once at worker startup; models stay resident in memory across jobs (`0s` reload per job).
- **Queue Claim Latency:** `~0.3s – 2.0s` (`--poll-interval 2.0`).
- **Pre-processing + Vocos Decode + Stitch + MP3/SRT + Cloud Upload:** `< 0.8s` preprocessing + `~2.0s – 2.2s` post-processing/upload combined.
- **CPU Inference (`NFE16`, short 1–2 sentence scripts, `8–11s` reference):**
  - Idle isolated terminal (`pri=47`, `5.86` effective cores): **`72.5s – 138.0s`** (`~1.2 – 2.3 min`).
  - Live `LaunchAgent` before QoS fix (`pri=20` background daemon throttling + thermal `100–122`): `226.3s – 244.7s` (click-to-playable `258.7s`).
  - Live `LaunchAgent` after `ProcessType=Interactive`, `LowPriorityIO=false`, `OMP_WAIT_POLICY=PASSIVE` (`pri=31`, `467%–515%` CPU):
    - Exact benchmark script (`3.51s` audio): **`140.07s`** (`1.75x` faster).
    - Short English live E2E (`job_c2fe08471623`, `2.84s` audio): **`136.30s`** synthesis (`160.00s` click-to-playable).
    - Short Telugu live E2E (`job_3c0442df7a43` on `david_opt_0_11s.wav`, `3.24s` audio): **`163.01s`** synthesis (`182.70s` click-to-playable).

---

## 5. Known Telugu Prosody Limitations

Verified during Phase 1 & Phase 2 expressive speech R&D (`EXPRESSIVE_TELUGU_EXPERIMENT_REPORT.md`, `PHASE_2_EXPRESSIVE_RND_REPORT.md`):
- **Reference Coupling:** Speaking rhythm, F0 range, and delivery style are inherited strictly from the reference clip. Flat read-aloud references (`english_ref_7e.wav`, F0 range `4.9 st` cross-lingual Telugu) sound noticeably more monotonic than matched conversational Telugu references (`telugu_ref_7e.wav`, `9.05–9.6 st` F0 range).
- **No Explicit Intonation / Stress Heads:** `SPRING_F5` lacks sentence-type prosody tokens; question contours on Telugu WH/yes-no questions frequently drift slightly downward (`-1.7` to `-3.5 st` phrase-final slope) even with `?` punctuation.
- **Inter-Sentence Pauses:** Turn-level splitting (`220–320 ms` pause + `12 ms` edge fades + edge-silence trimming) significantly improves pacing without modifying weights, though per-turn synthesis multiplies DiT compute time linearly per turn.
