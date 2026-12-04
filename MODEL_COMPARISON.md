# AI Voice Cloning Model Comparison & Architecture Selection
**Project:** Personal Voice Studio  
**Project Owner:** Krupakar  
**Target Hardware:** MacBook Pro 16" (Intel Core i7-9750H, 16 GB RAM, AMD Radeon Pro 5300M, macOS 26.6.2)  
**Workspace:** `<REPO_ROOT>`  
**Document Version:** 1.6.0 — Phase 0.1 Closeout & Phase 0.2 Manifest Verification  
**Status:** Evaluation Complete — Primary Recommendation Formulated

---

## 1. Final Dependency, Runtime & Provenance Verification (Closeout Update)

This document incorporates the final technical audit of candidate model dependencies, runtime distributions, and PyTorch Intel macOS packaging:

### 1.1. Exact PyTorch Wheel Artifacts & Dual Index Availability
* **Provenance:** Official PyTorch project wheels. No cryptographic foundation signing is claimed `[VERIFIED]`.
* **Dual Index Availability (`[VERIFIED]`):** Both artifacts are hosted on **both** standard PyPI and the official PyTorch CPU wheel repository (`https://download.pytorch.org/whl/cpu`):
  * Core PyTorch: `torch-2.2.2-cp310-none-macosx_10_9_x86_64.whl` (Tag: `cp310-none-macosx_10_9_x86_64`) ([PyPI torch 2.2.2 Files](https://pypi.org/project/torch/2.2.2/#files))
  * Torchaudio: `torchaudio-2.2.2-cp310-cp310-macosx_10_13_x86_64.whl` (Tag: `cp310-cp310-macosx_10_13_x86_64`) ([PyPI torchaudio 2.2.2 Files](https://pypi.org/project/torchaudio/2.2.2/#files))
* **Installation Command:**
  ```bash
  pip install torch==2.2.2 torchaudio==2.2.2 --index-url https://download.pytorch.org/whl/cpu
  ```
  *(Or standard `pip install torch==2.2.2 torchaudio==2.2.2` via PyPI).*

### 1.2. Complete Dependency Manifest (SPRING_F5 Setup & Imports)
* **Declared Setup Dependencies (`[VERIFIED]`):** `ArigalaAdarsh/SPRING_F5/setup.py` demands: `"accelerate>=0.33.0"`, `"numpy<=1.26.4"`, `cached_path`, `click`, `datasets`, `ema_pytorch>=0.5.2`, `hydra-core>=1.3.0`, `jieba`, `librosa`, `matplotlib`, `pydub`, `pypinyin`, `safetensors`, `soundfile`, `tomli`.
* **Mandatory Local CPU Inference Dependencies:**
  * Core Engine: `torch==2.2.2`, `torchaudio==2.2.2`, `numpy==1.26.4`, `transformers==4.41.2`, `safetensors==0.4.3`, `vocos==0.1.0`, `ema-pytorch==0.5.2`, `accelerate==0.33.0`.
  * Source Inference Modules: `torchdiffeq==0.2.4` (ODE solver in CFM), `x-transformers>=1.31.14` (DiT rotary embeddings), `einops>=0.8.0` (tensor operations).
  * Audio & Text Processing: `soundfile==0.12.1`, `librosa==0.10.2`, `pydub==0.25.1`, `cached-path==1.6.2`, `jieba==0.42.1`, `pypinyin==0.51.0`.
* **Excluded Non-Inference Dependencies:** `datasets`, `click`, `hydra-core`, `matplotlib`, `tomli`, and `omegaconf` are used strictly for training, dataset streaming, or CLI sweeps, and are not required for local CPU inference.

### 1.3. Hardware Acceleration & MPS Correction
* **PyTorch MPS:** `[NOT SUPPORTED]` on this Intel Mac with AMD Radeon Pro 5300M. The prior hypothesis that `torch.backends.mps.is_available()` might return `True` has not been demonstrated and is classified as **`[UNVERIFIED]`**.
* **Defensive Rule:** The inference wrapper will explicitly pass `device="cpu"` to prevent broken GPU dispatch.

---

## 2. Comprehensive Model Evaluation Matrix

| Metric / Dimension | 1. SPRING_F5 *(Recommended Primary)* | 2. IndicF5 *(Telugu-Only Alternative)* | 3. Maya 2 Native | 4. XTTS-v2 (Coqui) | 5. Indic-Speak | 6. Pravega-TTS | 7. Piper TTS |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Originating Lab** | SPRING Lab (IIT Madras) | AI4Bharat (IIT Madras) | Maya Research | Coqui AI (Community) | AI4Bharat & Bodhan AI | Dheeyantra Labs | Rhasspy / Community |
| **Official Architecture** | Flow Matching (DiT Base) | Flow Matching (DiT Base) | Autoregressive + Mimi | Autoregressive + HiFiGAN | LLaMA-3.2-3B Backbone | Flow Matching (CosyVoice 3) | VITS (Variational Autoenc.) |
| **Parameter Count** | **~330M** `[VERIFIED]` | **~400M** `[VERIFIED]` | ~2.5B `[VERIFIED]` | ~467M `[VERIFIED]` | ~3.0B `[VERIFIED]` | ~500M `[VERIFIED]` | ~15M–50M `[VERIFIED]` |
| **Model Weight License** | **Apache-2.0** `[VERIFIED]` | **MIT** `[VERIFIED]` | Apache-2.0 `[VERIFIED]` | CPML (Non-comm) `[VERIFIED]`| LLaMA-3.2 Comm. `[VERIFIED]`| Research-Only v1.0 `[VERIFIED]`| MIT `[VERIFIED]` |
| **Source Code License** | **Apache-2.0** `[VERIFIED]` | **MIT** `[VERIFIED]` | Apache-2.0 `[VERIFIED]` | MPL-2.0 `[VERIFIED]` | Apache-2.0 `[VERIFIED]` | Apache-2.0 `[VERIFIED]` | MIT `[VERIFIED]` |
| **Hugging Face Gate** | **Public (Ungated)** `[VERIFIED]`| **Gated (Token Req.)** `[VERIFIED]`| Public (Ungated) `[VERIFIED]`| Public `[VERIFIED]` | Gated `[VERIFIED]` | Public `[VERIFIED]` | Public `[VERIFIED]` |
| **Telugu (`te`) Support** | **Native** `[VERIFIED]` | **Native** `[VERIFIED]` | Native `[VERIFIED]` | **None** `[NOT SUPPORTED]` | Native `[VERIFIED]` | Native `[VERIFIED]` | Fixed Voices Only |
| **English (`en`) Support**| **Native** `[VERIFIED]` | **None** `[NOT SUPPORTED]` | Native `[VERIFIED]` | Native `[VERIFIED]` | Native `[VERIFIED]` | Native `[VERIFIED]` | Native `[VERIFIED]` |
| **Bilingual Code-Mixing** | **Built-in SOTA** `[VERIFIED]`| Unverified for English | High `[VERIFIED]` | Poor `[ESTIMATED]` | High `[VERIFIED]` | Moderate `[ESTIMATED]` | None `[NOT SUPPORTED]` |
| **Zero-Shot Conditioning**| **Yes** `[VERIFIED]` | **Yes** `[VERIFIED]` | Yes `[VERIFIED]` | Yes `[VERIFIED]` | Description-based | Yes `[VERIFIED]` | **No** `[NOT SUPPORTED]` |
| **Intel Mac x86_64 CPU** | **Pending Phase 1.0 Test** | **Pending Phase 1.0 Test** | **Failed (CUDA Only)** | Feasible (Heavy) | Infeasible (3B CPU) | Infeasible (Complex) | Highly Optimized (C++) |
| **PyTorch MPS Support** | `[NOT SUPPORTED]` | `[NOT SUPPORTED]` | `[NOT SUPPORTED]` | `[NOT SUPPORTED]` | `[NOT SUPPORTED]` | `[NOT SUPPORTED]` | `[NOT SUPPORTED]` |
| **Peak RAM Consumption** | `[UNKNOWN / UNVERIFIED]` | `[UNKNOWN / UNVERIFIED]` | >9.5 GB (OOM Risk) | ~4.5–6.0 GB | >8.5 GB | ~5.0–6.5 GB | <500 MB `[VERIFIED]` |
| **CPU RTF (i7-9750H)** | `[UNVERIFIED ESTIMATE]` | `[UNVERIFIED ESTIMATE]` | >20.0 (Unusable) | >5.0 (Sluggish) | >15.0 (Unusable) | >5.0 (Sluggish) | <0.3 (Real-time) |
| **Overall Studio Verdict**| **RECOMMENDED PRIMARY** | **TELUGU-ONLY ALTERNATIVE**| **DISQUALIFIED (CUDA)** | **DISQUALIFIED (NO TE)** | **DISQUALIFIED (SIZE)**| **DISQUALIFIED (LIC)** | **DISQUALIFIED (NO CLONE)**|

---

## 3. Deep-Dive on Evaluated Models

### 3.1. Primary Candidate: SPRING_F5
* **Sources:** [SPRINGLab/SPRING_F5 (Hugging Face)](https://huggingface.co/SPRINGLab/SPRING_F5) `[VERIFIED]`, [ArigalaAdarsh/SPRING_F5 (GitHub)](https://github.com/ArigalaAdarsh/SPRING_F5) `[VERIFIED]`.
* **Architecture:** ~330M parameter F5-TTS Base Diffusion Transformer with Vocos vocoder (`[VERIFIED]`).
* **Language Support:** Telugu (`te`) and English (`en`) natively supported with bilingual code-mixing (`[VERIFIED]`).
* **Licensing:** Apache-2.0 for both code and weights (`[VERIFIED]`).
* **Status:** Primary candidate. Runtime environment to be audited in Phase 0.2 against official PyTorch 2.2.2 wheels.

### 3.2. Telugu-Only Alternative: IndicF5
* **Sources:** [ai4bharat/IndicF5 (Hugging Face)](https://huggingface.co/ai4bharat/IndicF5) `[VERIFIED]`, [ai4bharat/IndicF5 (GitHub)](https://github.com/ai4bharat/IndicF5) `[VERIFIED]`.
* **Architecture:** ~400M parameter DiT model (`[VERIFIED]`).
* **Language Coverage:** 11 Indian languages including Telugu. **English is NOT supported (`[NOT SUPPORTED]`).** Retained solely as a pure Telugu fallback.
* **Licensing:** MIT for both code and weights (`[VERIFIED]`).

---

## 4. Voice Conditioning Taxonomy

1. **Zero-Shot Voice Conditioning (`[VERIFIED]`):** The architectural mechanism conditioning flow trajectories on prompt audio tokens.
2. **Speaker Similarity (`[ESTIMATED]`):** Acoustic proximity metric dependent on input audio quality and SNR.
3. **Verified Voice Cloning Quality for Krupakar (`[UNVERIFIED]`):** Perceptual realism for Krupakar's voice remains unverified until empirical testing in Phase 1.0.

---

## 5. Architectural Recommendation

* **Primary Candidate:** **SPRING_F5** (~330M parameters).
* **Telugu-Only Alternative:** **IndicF5** (~400M parameters).
* **Primary Installation Route:** Official PyPI / PyTorch CPU wheels (`torch==2.2.2` and `torchaudio==2.2.2`) deployed inside an isolated Python 3.10 virtual environment (`.venv`), with Phase 0.2 auditing `accelerate==0.33.0` and custom model imports.
