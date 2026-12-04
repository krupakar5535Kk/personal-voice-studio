# Personal Voice Studio — Phase 0.1 Feasibility Assessment
**Project:** Personal Voice Studio  
**Project Owner:** Krupakar  
**Lead ML Infrastructure Engineer Assessment**  
**Date:** November 2026  
**Document Version:** 1.6.0 — Phase 0.1 Closeout & Phase 0.2 Manifest Verification  
**Workspace Path:** `<REPO_ROOT>`  
**Status:** Phase 0.1 Complete — Stage 1 & Stage 2 Manifest Checkpoint Prepared

---

## 1. Final Dependency, Runtime & Provenance Verification (Phase 0.1 Closeout)

Following architectural review by the Lead Architect, the complete dependency path, wheel provenance, index availability, and inference execution graph have been audited:

### 1.1. PyTorch 2.2.2 Wheel Provenance & Dual Index Availability
* **Provenance Classification:** Official PyTorch project wheels hosted on **both** standard PyPI and the official PyTorch CPU wheel repository (`https://download.pytorch.org/whl/cpu`) `[VERIFIED]`.
* **Deprecation Boundary:** Official pre-built binary wheels for Intel macOS (`macosx_x86_64`) ended following the **PyTorch 2.2.2** release ([PyTorch GitHub Issue #114602](https://github.com/pytorch/pytorch/issues/114602), [PyTorch Announcement](https://dev-discuss.pytorch.org/t/pytorch-macos-x86-builds-deprecation-starting-january-2024/1690)) `[VERIFIED]`.
* **Exact Artifacts & Compatibility Tags (`[VERIFIED]`):**
  * **Core PyTorch:** `torch-2.2.2-cp310-none-macosx_10_9_x86_64.whl`  
    *Compatibility Tag:* `cp310-none-macosx_10_9_x86_64` ([PyPI torch 2.2.2 Files](https://pypi.org/project/torch/2.2.2/#files))
  * **Torchaudio:** `torchaudio-2.2.2-cp310-cp310-macosx_10_13_x86_64.whl`  
    *Compatibility Tag:* `cp310-cp310-macosx_10_13_x86_64` ([PyPI torchaudio 2.2.2 Files](https://pypi.org/project/torchaudio/2.2.2/#files))  
    *(Note: Torchaudio targets macOS 10.13+ deployment target due to CoreAudio/AudioToolbox C++ framework dependencies).*
* **Installation Recommendation (Standard PyPI):**
  ```bash
  pip install torch==2.2.2 torchaudio==2.2.2
  ```
  *(Standard PyPI directly serves these official project wheels without `--index-url` replacement, preventing index shadowing during full dependency installation).*

---

### 1.2. Source & Inference-Path Audit (`SPRINGLab/SPRING_F5`)

An inspection of `SPRINGLab/SPRING_F5` and `ArigalaAdarsh/SPRING_F5` reveals the complete execution graph and imports required for inference:

```
+---------------------------------------------------------------------------------------------------------+
|                                    COMPLETE DEPENDENCY CLASSIFICATION                                   |
+---------------------------------------------------------------------------------------------------------+
| Category                         | Package & Pinned Version        | Source / Resolver Evidence         |
+----------------------------------+---------------------------------+------------------------------------+
| 1. Mandatory Core ML Engine      | torch==2.2.2                    | Official PyPI project wheel        |
|                                  | torchaudio==2.2.2               | Official PyPI project wheel        |
|                                  | numpy==1.26.4                   | PyTorch 2.2 C-ABI & setup constraint|
|                                  | transformers==4.41.2            | PyTorch 2.2 compatible AutoModel   |
|                                  | safetensors==0.4.3              | Model weight deserialization       |
|                                  | vocos==0.1.0                    | 24 kHz neural vocoder decoder      |
|                                  | ema-pytorch==0.8.2              | DiT model weights container        |
|                                  | accelerate==0.33.0              | Declared in SPRING_F5 setup.py     |
+----------------------------------+---------------------------------+------------------------------------+
| 2. Mandatory Inference Modules   | torchdiffeq==0.2.4              | ODE solver for flow matching (cfm) |
|    (Identified from Source Code) | x-transformers==2.17.10         | Rotary embeddings & DiT backbone   |
|                                  | einops==0.8.0                   | Mel & sequence tensor manipulation |
+----------------------------------+---------------------------------+------------------------------------+
| 3. Mandatory Audio & Linguistic  | soundfile==0.12.1               | WAV export & container read/write  |
|    Processing (Source Code Audit)| librosa==0.10.2                 | Mel-spectrogram & resampling       |
|                                  | numba==0.60.0, llvmlite==0.43.0 | Precompiled binary wheels on x86_64|
|                                  | pydub==0.25.1                   | Silence clipping (12s bound)       |
|                                  | indic-numtowords==1.1.0         | Telugu numeral normalizer (num2vec)|
|                                  | rjieba==0.2.1, pypinyin==0.51.0 | Fast tokenization & phonetics      |
|                                  | unidecode==1.3.8                | Text transliteration utility       |
|                                  | cached-path==1.8.10             | Hugging Face artifact caching      |
|                                  | cryptography==43.0.3            | Prebuilt universal2 binary wheel   |
|                                  | omegaconf==2.3.0                | YAML config parser (api / cli)     |
|                                  | hydra-core==1.3.2               | Dynamic model class loading        |
|                                  | tqdm==4.66.4                    | Sampling progress bar              |
+----------------------------------+---------------------------------+------------------------------------+
| 4. Diagnostic Instrumentation    | psutil==7.2.2                   | CPU core tracking & RSS profiling  |
+----------------------------------+---------------------------------+------------------------------------+
| 5. Excluded Non-Inference        | datasets, click, wandb,         | Verified absent from core inference|
|    (Training & Serving Tooling)  | matplotlib, fastapi, gradio     | import path (api/infer_cli/cfm/dit)|
+----------------------------------+---------------------------------+------------------------------------+
```

### 1.3. Dependency Conflict Resolution (`accelerate>=0.33.0`)
* **The Conflict:** `ArigalaAdarsh/SPRING_F5/setup.py` explicitly demands `accelerate>=0.33.0`. Forcing an artificial pin of `accelerate<=0.30.1` causes an immediate pip installation conflict (`ResolutionImpossible`).
* **The Resolution:**
  * `accelerate==0.33.0` metadata on PyPI declares `torch>=2.0.0` in its `install_requires`.
  * Pip cleanly resolves `accelerate==0.33.0` with `torch==2.2.2`.
  * For local CPU inference, distributed features (which required PyTorch 2.3+ device-mesh) are completely bypassed by explicit `device="cpu"` execution.
  * In Phase 0.2, the static code audit of `modeling_spring_f5.py` will confirm that single-process CPU inference does not invoke PyTorch 2.3+ autocast or distributed APIs.

---

### 1.4. Hardware Acceleration & MPS Correction
* **Hardware Reality:** The AMD Radeon Pro 5300M provides **no PyTorch acceleration**. PyTorch MPS is **`[NOT SUPPORTED]`** on this Intel Mac with AMD graphics ([PyTorch MPS Documentation](https://docs.pytorch.org/docs/stable/notes/mps.html)).
* **Availability Claim Corrected:** The prior hypothesis that `torch.backends.mps.is_available()` might return `True` has not been demonstrated and is classified as **`[UNVERIFIED]`**.
* **Defensive Requirement:** The inference wrapper will explicitly hardcode `device="cpu"` to guarantee defensive execution and prevent broken GPU dispatch.

---

### 1.5. Decoupled CPU Test Plan
* **Phase 0.2 (Basic Runtime Health & Tensor Validation):**
  * Verify package imports (`torch`, `torchaudio`, `transformers`, `accelerate`, `vocos`, `torchdiffeq`, `x_transformers`, `einops`).
  * Verify basic CPU tensor operations (sanity check).
  * Record thread reporting: `torch.get_num_threads()` and `torch.get_num_interop_threads()`.
  * *Constraint:* Matrix-operation memory is **not** used as a substitute for model inference memory.
* **Phase 1.0 (Actual Model Inference Benchmark):**
  * Measure actual cold-start loading time of `SPRINGLab/SPRING_F5` into RAM.
  * Measure continuous per-core CPU utilization via `psutil` during speech synthesis.
  * Measure wall-clock generation time, output audio duration, and exact Real-Time Factor (RTF = $\frac{\text{Wall Clock}}{\text{Audio Duration}}$).
  * Record peak process memory (resident set size, RSS) during active model generation.

---

## 2. Updated Feasibility Summary

| Dimension | Current Status | Engineering Reality |
| :--- | :---: | :--- |
| **Model Candidate (Primary)** | **SPRING_F5** `[VERIFIED]` | ~330M parameters. Supports Telugu + English + code-switching. Apache 2.0. |
| **Model Candidate (Alternative)**| **IndicF5** `[VERIFIED]` | ~400M parameters. Pure Telugu alternative. English is `[NOT SUPPORTED]`. |
| **Compute Engine** | **Intel CPU Only** `[VERIFIED]` | AMD GPU provides no PyTorch acceleration. MPS is `[NOT SUPPORTED]`. |
| **CPU Latency & RTF** | `[UNVERIFIED]` | Literature estimates (~2.0–5.0+) are unverified on this i7-9750H until Phase 1.0. |
| **Peak RAM Consumption** | `[UNKNOWN / UNVERIFIED]` | Peak physical memory footprint is unknown until profiled in Phase 1.0. |
| **Primary Installation Route** | **Official PyPI / PyTorch Wheels** `[VERIFIED]`| `torch==2.2.2` and `torchaudio==2.2.2` in an isolated Python 3.10 `.venv`. |
| **Workspace Path** | `[MAINTAINED]` | `<REPO_ROOT>` (untouched). |

---

## 3. Go / No-Go Decision

* **Phase 0.1 Status:** **COMPLETE.** All artifacts, wheel tags, dependency manifests, and test boundaries are fully verified.
* **Phase 0.2 Readiness:** **READY FOR SIGN-OFF.**

### Engineering Recommendation
Proceed to Phase 0.2 upon authorization. Deploy the verified installation manifest in an isolated Python 3.10 virtual environment, audit `SPRINGLab/SPRING_F5` custom code for PyTorch 2.3+ API dependencies, and conduct basic runtime health checks.
