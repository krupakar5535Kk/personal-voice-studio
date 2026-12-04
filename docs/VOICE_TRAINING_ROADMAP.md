# Telugu Voice Training & Fine-Tuning Roadmap

**Status:** Planning / Feasibility Study (No training has been initiated; current baseline remains frozen `SPRING_F5` `NFE16`.)

---

## 1. Telugu Voice Training Objectives

Improve generated Telugu and mixed Telugu-English speech beyond zero-shot `SPRING_F5` baselines so outputs sound genuinely expressive across specific creator domains while preserving exact speaker identity:

- **Voice Identity Preservation:** Maintain recognizable timbre, formant structure, speaking cadence, and natural Telugu-English code-switching characteristics of each authorized speaker (`Krupakar`, `David Anna`, etc.).
- **Telugu Prosody & Rhythm:** Overcome the observed Phase 2 limitation where phrase-final F0 slopes on Telugu questions drift negative (`-1.7` to `-3.5 st`) and conversational emphasis relies solely on the reference prompt.
- **Target Delivery Styles:**
  1. **Conversational Delivery:** Natural everyday phrasing, smooth inter-clause transitions, realistic question rises vs statement falls, and brief breath-like pauses.
  2. **YouTube / Video Narration:** Clear articulation, steady medium pacing (`~6–8 onset peaks/speech-s`), engaging energy across 5–30 minute scripts without fatigue or pitch monotony.
  3. **Advertising Delivery:** Crisper consonant transients, brighter loudness dynamics (`~5+ dB` voiced RMS variance), punchy short-phrase emphasis, and controlled tight pauses.
  4. **Cinematic Narration:** Slower authoritative phrasing, deeper dynamic headroom, deliberate clause pauses, and rich pitch expressivity without theatrical over-exaggeration.

---

## 2. Dataset Requirements

Training or adapter fine-tuning of a Diffusion Transformer (`F5-TTS` / `SPRING_F5` family) depends strictly on clean, time-aligned, single-speaker recordings:

- **Audio Technical Standard:**
  - `24,000 Hz` mono, uncompressed PCM (`WAV`), normalized RMS (`~ -20` to `-16 dBFS`), `0` digital clipping, minimal room reverb/fan noise.
  - Utterance segmentation into **4–12 second** clean breath-bounded clips (matching `SPRING_F5`'s `<= 12s` conditioning horizon without mid-word truncation).
- **Transcript & Script Fidelity:**
  - Exact **verbatim** transcripts paired clip-for-clip (Telugu words written accurately in Telugu Unicode `U+0C00–U+0C7F`; natural English technical/borrow words either in consistent spoken Telugu transliteration or clean Latin according to target training tokenizer behavior).
  - Punctuation calibrated strictly to actual acoustic pauses and question/exclamation boundaries.
- **Style Coverage & Minimum Data Scale Targets (To Be Empirically Validated):**
  - *Prompt Library Approach (Zero Training Cost):* Curating 3–5 clean **8–11s** reference prompts per voice profile—one each for conversational, narration, advertising, and questioning—can already steer `SPRING_F5` zero-shot prosody with `$0` training cost.
  - *Speaker Adapter / LoRA Fine-Tuning:* Requires multi-minute to multi-hour studio recordings per speaker across target styles (`~30–120+` minutes of clean aligned clips for meaningful prosody adaptation; exact convergence curve must be benchmarked on validation splits before claiming style gains).

---

## 3. Evaluation Methodology

Every future fine-tuning checkpoint or style-prompt candidate must pass controlled `seed`-pinned comparison against the `NFE16` baseline using [`experiments/expressive_telugu/analyze_audio.py`](../experiments/expressive_telugu/analyze_audio.py) plus human listening tests:

1. **Automated Integrity & Acoustic Metrics:**
   - Zero `NaN`/`Inf`, valid `24 kHz PCM_16`, peak `<= 0.95`, RMS stability.
   - Speaking pace (`onset_rate_hz`, speech-to-silence ratio), voiced dynamic range (`voiced_rms_std_db`), pitch dispersion (`F0 std`, `P5–P95 range` in semitones, `IQR`), and phrase-final `F0` slope (verifying rising vs falling question contours).
   - CPU generation time & RTF (`< 140s` target for short desktop scripts under `NFE16`).
2. **Perceptual Listening & Intelligibility Checks:**
   - Bilingual scripts from `backend/tests/test_language_pipeline.py` & Phase 2 (`Telugu-only Q&A`, `English-only`, `Telugu+English`, `English+Telugu`, `Telugu+numbers`).
   - Blind ABX / MOS-style listening comparison checking pronunciation clarity, absence of cross-lingual garble, natural punctuation pauses, and speaker similarity against held-out real speech.

---

## 4. Fine-Tuning Feasibility Investigation (Zero-Budget Constraint)

Before starting any training work, evaluate hardware constraints realistically:

- **Local Intel Mac (`Core i7-9750H`, `16 GB RAM`, CPU-only):**
  - **Cannot practically fine-tune `SPRING_F5` (~330M params):** Forward+backward passes + Adam optimizer states for DiT exceed practical CPU compute (single inference step sequence already takes `~114–160s`, making thousands of training steps infeasible locally and memory-tight at `16 GB` system RAM).
  - *What CAN run locally for $0:* Style-specific 8–11s reference prompt curation (`experiments/`), local text/turn/pause planning, acoustic evaluation (`analyze_audio.py`), and ONNX/INT8/pruning latency R&D if evaluated separately.
- **Potential Zero-Budget / Future Training Paths to Investigate:**
  1. **Zero-Training Prompt Conditioning (Immediate, $0):** Build separate curated style-reference recordings (`conversational`, `narration`, `ad-read`, `cinematic`) within the existing `/profiles` history workflow so `SPRING_F5` matches each style naturally without training.
  2. **Adapter / LoRA Fine-Tuning on Ephemeral Free-Tier GPU Environments (If Approved Later):** Upstream `SPRING_F5` (`src/SPRING_F5/f5_tts/train/finetune_cli.py`) already includes Accelerate-based F5-TTS fine-tuning scripts (`finetune_cli.py`). Feasibility on ephemeral free-tier GPU notebooks (e.g., Kaggle/Colab within strict zero-budget limits, using private non-redistributed user voice clips under owner consent) should be benchmarked for VRAM fit (`fp16`/LoRA) and checkpoint compatibility with CPU `NFE16` inference before any training starts.
  3. **Rule:** No training run, dataset export, or external GPU upload shall begin without explicit Project Owner approval and strict privacy controls.
