# Personal Voice Studio — Final Voice Engine Configuration (Frozen Baseline)
**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Project Owner:** Krupakar  
**Lead Architect / Technical Reviewer:** ChatGPT  
**Implementation Engineer:** Google Antigravity  
**Date:** November 28, 2026  
**Workspace:** `<REPO_ROOT>`  
**Status:** **PROVISIONAL FINAL BASELINE FROZEN (STAGE 7F)**

---

## 1. Model & Vocoder Versions / Revisions

| Component | Source / Repository | Pinned Revision / Commit | Architecture |
| :--- | :--- | :--- | :--- |
| **TTS Engine Source** | `ArigalaAdarsh/SPRING_F5` (`src/SPRING_F5`) | `c5efea95143503e8571b739a95972c65740e7946` | `CFM(DiT(dim=1024, depth=22, heads=16, ff_mult=2, text_dim=512, conv_layers=4, text_mask_padding=True))` |
| **TTS Model Weights** | `SPRINGLab/SPRING_F5` (Hugging Face) | `7c9a18e697184658a34b2e30be81cdac33349067` | `337,541,220` params (`364` EMA `float32` tensors), `vocab_size=3413` |
| **Neural Vocoder** | `charactr/vocos-mel-24khz` (Hugging Face) | `0feb3fdd929bcd6649e0e7c5a688cf7dd012ef21` | `Vocos` (`vocos==0.1.0`), `13,531,650` params, `n_mels=100`, `n_fft=1024`, `hop_length=256` |
| **Runtime Environment** | `.venv` (`Python 3.10.22`) | `89` `pip freeze` packages | `torch==2.2.2`, `torchaudio==2.2.2`, `safetensors==0.4.3`, `indic-numtowords==1.1.0` |

---

## 2. Verified Checkpoint Paths & SHA256 Hashes

| Asset | Local Path | Size (Bytes) | Verified SHA256 |
| :--- | :--- | :---: | :--- |
| **Original Checkpoint (Preserved)** | `src/SPRING_F5/checkpoints/model_170000.pt` | `5,401,308,398` | `6824673c8b5e570b2f5ef231e19be2f9e756cfccddee63650ed96f77510092ba` |
| **Active Inference Weights (EMA)** | `src/SPRING_F5/checkpoints/model_170000_ema.safetensors` | `1,350,209,776` | `f73b3778781f61157063d9fa9a887e9547c0ebff5ccd474c1e7b08d8880ec695` |
| **Tokenizer Vocabulary** | `src/SPRING_F5/checkpoints/vocab.txt` | `14,649` | `880361520170a77a0936f7e3fd81a38dc1a6faf139d6daede781d67d63cc5a0d` |
| **Vocos Weights** | `src/SPRING_F5/checkpoints/vocos-mel-24khz/pytorch_model.bin` | `54,365,991` | `97ec976ad1fd67a33ab2682d29c0ac7df85234fae875aefcc5fb215681a91b2a` |
| **Vocos Configuration** | `src/SPRING_F5/checkpoints/vocos-mel-24khz/config.yaml` | `461` | `da9033922f969a47f0c160010226919e59f27761fd5066f3828d46de6650b0fc` |

---

## 3. Frozen Language Configurations (English & Telugu)

### 3.1. Shared Inference Parameters (CPU-Only)

| Parameter | Frozen Value | Notes |
| :--- | :--- | :--- |
| **Execution Device** | `cpu` (strictly enforced) | No CUDA or MPS; every load/infer call must pass `device="cpu"` |
| **CFG Strength (`cfg_strength`)** | `2.0` | Selected for both English and Telugu; Telugu `cfg=1.3` explicitly rejected |
| **NFE Steps (`nfe_step`)** | `32` | Default Euler integration step count |
| **Sway Coefficient (`sway_sampling_coef`)** | `-1.0` | Default flow-matching time-step sway |
| **Speed (`speed`)** | `1.0` | Natural speaking speed multiplier |
| **ODE Method (`ode_method`)** | `"euler"` | Fixed ODE solver |
| **EMA Weights (`use_ema`)** | `True` | Loaded via `model_170000_ema.safetensors` |
| **Mel Spec / Vocoder (`mel_spec_type`)** | `"vocos"` (`is_local=True`) | Offline local Vocos loading (`config.yaml` + `pytorch_model.bin`) |
| **Output Format & Sample Rate** | `WAV` (`PCM_16`, mono, `24,000 Hz`) | `target_sample_rate = 24000` |
| **Auto-Transcribe (`Whisper`)** | **Disabled** | Explicit reference transcript mandatory |

### 3.2. English Frozen Reference (`lang='en'`)
* **Master Recording (Preserved):** `inputs/reference/english_original.mp4` (`998,942` B, SHA256 `d445331fb15c47d1a3b55baeeb5e0c4fcd9613847ec8396854c10c747640e66f`)
* **Master 24 kHz WAV:** `inputs/reference/working/english_master_24k.wav` (`61.461s`)
* **Frozen Reference Audio:** `inputs/reference/stage7e/english_ref_7e.wav` (`10.155s`, `487,502` B, SHA256 `61937633a84b8ed1f39504d91ec6e3e58b4bf41e1f1193c27fcaf1a335c5790c`, `50.20s -> 60.30s`)
* **Frozen Reference Transcript:**  
  `"The season changed, and winter arrived. Andy had plenty of food and warm home, but poor Greg was shivering and starving, cold with nothing to eat."`
* **Selected Reference Output Artifact:** `outputs/stage7e/stage7e_en_cfg20.wav` (`260,140` B, SHA256 `ac035c84470d012ed96aae978d080c36d7e5a8b3cd54484ac845861b6cc8ca96`)

### 3.3. Telugu Frozen Reference (`lang='te'`)
* **Master Recording (Preserved):** `inputs/reference/telugu_original.mp4` (`984,735` B, SHA256 `19b314a4cebaf4d89afcfedcfc36fb73e61d2f09dd6a23ab4fc0d0a2a4e15857`)
* **Master 24 kHz WAV:** `inputs/reference/working/telugu_master_24k.wav` (`60.587s`)
* **Frozen Reference Audio:** `inputs/reference/stage7e/telugu_ref_7e.wav` (`9.301s`, `446,542` B, SHA256 `9dbc2e5cf79a9c578d73ea90d4aa09b5a8fc9cdda6575171c2fbed7352e7e3b0`, `36.24s -> 45.47s`)
* **Frozen Reference Transcript:**  
  `"మళ్లీ అక్కడి నుండి చూస్తే దూరం నుంచి ఓ నీళ్లు ఉన్నట్టు కనిపిస్తుంది. మళ్లీ దగ్గరికి వెళ్తే అక్కడ వాటర్ లేవు."`
* **Selected Reference Output Artifact:** `outputs/stage7e/stage7e_te_cfg20.wav` (`343,596` B, SHA256 `388f61b7d7679f9e2673762e3d6fafb202b7674f35b34bfd695372020af38b1c`)

---

## 4. Known Limitations & Performance Expectations

1. **CPU Inference Latency:** Measured Stage 7E baseline at `nfe_step=32` on Intel Core i7-9750H (6 cores, CPU-only) is `~54–69x` RTF (`~6.2–6.4` minutes wall-clock time for `5.4–7.2s` of generated audio).
2. **Memory Footprint:** Measured peak RSS during model loading and generation is `~1.70–1.81 GB` (`1,740.39 MB` in Stage 7E).
3. **Runtime Import Compatibility Shims Required (Until Stage 8 Wrapper / Patch):** Importing `src/SPRING_F5` untouched on `.venv` (`torch==2.2.2`, no `wandb`, no `matplotlib`) requires three in-memory shims: `f5_tts.model.trainer` stub (`wandb`), `matplotlib` stub, and `torch.xpu` shim (`utils_infer.py:42`), plus disabling `utils_infer.transcribe` to prevent Whisper downloads.
4. **Zero-Shot Voice Similarity Qualification:** `SPRING_F5` uses zero-shot in-context mel prompting without a dedicated speaker-identity encoder. Subjective similarity is evaluated by the Project Owner; objective acoustic metrics do not prove subjective speaker identity.
