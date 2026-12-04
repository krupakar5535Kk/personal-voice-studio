# Personal Voice Studio — Technical Risk Assessment & Mitigation
**Project:** Personal Voice Studio  
**Project Owner:** Krupakar  
**Target Hardware:** MacBook Pro 16" (Intel Core i7-9750H, 16 GB RAM, AMD Radeon Pro 5300M, macOS 26.6.2)  
**Workspace:** `<REPO_ROOT>`  
**Document Version:** 1.7.0 — Phase 0.2 Stage 3 & Stage 4 Verified  
**Status:** Phase 0.2 Complete — Awaiting Phase 1.0 Authorization

---

## 1. Final Dependency, Runtime & Provenance Verification (Phase 0.2 Closeout)

This risk registry incorporates the latest empirical findings from the completed Phase 0.2 Stage 3 (package installation) and Stage 4 (runtime verification):

* **Stage 3 Package Installation (`[VERIFIED]`):**
  * `.venv/bin/python -m pip install -r requirements.txt` executed with exit code 0 via standard PyPI.
  * All 71 packages installed successfully from binary wheels (except pure Python `encodec` and `antlr4-python3-runtime` tarballs).
  * Zero C/C++ or Rust compiler toolchains were invoked during installation.
* **Stage 4 Runtime & Kernel Verification (`[VERIFIED]`):**
  * **Intermediate vs Final Validation History:**
    * *Attempt 1 (Task 636 - Canceled):* An initial verification one-liner was canceled after identifying that `cached_path` does not expose a module-level `__version__` attribute (`AttributeError`).
    * *Attempt 2 (Task 668 - Succeeded):* Unbuffered incremental import verification confirmed all 16 target packages import without errors.
    * *Attempt 3 (Task 692 - Succeeded):* Dedicated device probe examined MPS behavior on Darwin; confirmed that while the OS Metal API responds, PyTorch MPS must not be used on this Intel Mac with AMD GPU due to memory constraints and driver instability.
    * *Final Validation (Succeeded - Exit Code 0):* Complete runtime validation using `importlib.metadata.version` verified all 16 target packages, performed tensor operations, and logged system telemetry.
  * `torch==2.2.2` and `torchaudio==2.2.2` imported and executed without errors.
  * `torch.cuda.is_available()` confirmed `False`.
  * **CPU-Only Execution Boundary:** This Intel Mac environment is strictly CPU-only for PyTorch. The AMD Radeon Pro 5300M GPU cannot use PyTorch MPS. All PyTorch operations must explicitly pass `device="cpu"` to prevent unstable or unsupported GPU dispatch.
  * CPU tensor allocation and 1024x1024 matrix multiplication confirmed operating on device `cpu` with Frobenius norm calculated correctly.
  * CPU thread settings recorded as measured values: `torch.get_num_threads() = 6`, `torch.get_num_interop_threads() = 12`.
  * System diagnostics via `psutil==7.2.2`: 6 physical cores, 12 logical cores, 16.00 GB total RAM (5.25 GB available, 32.8% free at test time), validation process RSS: 331.50 MB.
* **System & Environment Isolation (`[VERIFIED]`):**
  * macOS system Python at `/usr/bin/python3` remains completely untouched at `Python 3.9.6`.
  * Local virtual environment `.venv` contains only the authorized packages.
  * Model source repository `src/SPRING_F5` remains clean at commit `c5efea95143503e8571b739a95972c65740e7946`.
  * Exactly zero model weight files (`.pt`, `.pth`, `.bin`, `.safetensors`, `.onnx`, `.ckpt`) exist in the workspace.
* **PyTorch Wheel Provenance & Dual Index Availability (`[VERIFIED]`):** Official PyTorch project wheels for Intel macOS ended at **PyTorch 2.2.2**. They are hosted and available on **both** standard PyPI and the official PyTorch CPU wheel repository (`https://download.pytorch.org/whl/cpu`):
  * `torch-2.2.2-cp310-none-macosx_10_9_x86_64.whl` (Tag: `cp310-none-macosx_10_9_x86_64`) ([PyPI torch 2.2.2](https://pypi.org/project/torch/2.2.2/#files))
  * `torchaudio-2.2.2-cp310-cp310-macosx_10_13_x86_64.whl` (Tag: `cp310-cp310-macosx_10_13_x86_64`) ([PyPI torchaudio 2.2.2](https://pypi.org/project/torchaudio/2.2.2/#files))
* **The `accelerate>=0.33.0` & `cached-path` Dependency Resolution (`[VERIFIED]`):**
  * `ArigalaAdarsh/SPRING_F5/setup.py` explicitly demands `"accelerate>=0.33.0"`.
  * `accelerate==0.33.0` declares `torch>=2.0.0` in its metadata, allowing pip to resolve it cleanly alongside `torch==2.2.2`.
  * Resolver audit revealed that legacy `cached-path==1.6.2` constrained `huggingface-hub<0.22.0`, conflicting with `transformers==4.41.2` (`huggingface-hub>=0.23.0`). Pinning exact `cached-path==1.8.10` and `huggingface-hub==0.36.2` completely resolved this conflict without index shadowing.
* **Exclusion of `click` and `datasets` from Core Inference Path (`[VERIFIED]`):**
  * Codebase inspection confirmed `import click` is strictly confined to Gradio launchers (`infer_gradio.py:13`, `finetune_gradio.py:18`). The core inference CLI (`infer_cli.py`) uses Python standard library `argparse`, and `api.py` uses direct parameter passing.
  * Codebase inspection confirmed `import datasets` is strictly confined to training data samplers (`model/dataset.py:7-8`, `model/trainer.py:19`). Neither `api.py`, `infer_cli.py`, `utils_infer.py`, `cfm.py`, nor `dit.py` imports `dataset.py` or `datasets`.
* **Standard PyPI Resolution (`[VERIFIED]`):**
  * All packages—including `torch==2.2.2` and `torchaudio==2.2.2`—are installed directly from standard PyPI without replacing the index URL (`--index-url`), preventing dependency isolation issues.
* **Diagnostic Instrumentation (`[SEPARATED]`):**
  * `psutil==7.2.2` is isolated as a diagnostic benchmarking dependency in Category B, separated from mandatory model inference dependencies.
* **Unpinned Compilation Hazards Prevented (`[VERIFIED]`):**
  * Unpinned `numba` attempts to fetch `0.68.1` sdist, triggering local LLVM compilation. Pinning `numba==0.60.0` and `llvmlite==0.43.0` guarantees precompiled binary wheels on Intel macOS.
  * Unpinned `cached-path` pulls latest `cryptography` sdist, which requires the Rust compiler (`cargo`). Pinning `cryptography==43.0.3` resolves to a precompiled `cp39-abi3-macosx_10_9_universal2` binary wheel.
  * Unpinned `x-transformers` pulls version 2.32+, introducing `accelerated-scan` with C++ CUDA kernels. Pinning `x-transformers==2.17.10` eliminates this dependency.
* **Conda-Forge osx-64 Status (`[UNRESOLVED / UNVERIFIED]`):**
  * While `conda-forge::pytorch=2.4.1` exists for `osx-64`, a matching Python 3.10 artifact for `torchaudio` 2.4.1 has **not been established**.
  * Conda-Forge is withdrawn as a confirmed fallback for Python 3.10.
* **Hardware Acceleration & MPS Reality (`[CPU-ONLY ENVIRONMENT]`):**
  * This Intel Mac environment is strictly CPU-only for PyTorch. PyTorch MPS acceleration cannot be used with the AMD Radeon Pro 5300M GPU.
  * The inference wrapper must explicitly set `device="cpu"` to guarantee deterministic CPU execution and prevent broken GPU dispatch.
* **Decoupled Testing Boundaries (`[VERIFIED]`):**
  * Phase 0.2 verifies basic imports, CPU tensor arithmetic, and thread reporting (`torch.get_num_threads()`). Matrix operations are **not** used as a proxy for model memory.
  * Phase 1.0 benchmarks actual model inference latency, per-core CPU utilization (`psutil`), audio duration, RTF, and peak process RSS memory.

---

## 2. Risk Matrix Overview

| ID | Risk Category | Risk Description | Probability | Severity | Mitigation Status |
| :---: | :--- | :--- | :---: | :---: | :---: |
| **TR-01** | Compute & Performance | High CPU Inference Latency (Empirically Unverified) | High | Medium | **Mitigated by Architecture** |
| **TR-02** | Hardware Acceleration | Unsupported PyTorch MPS on x86_64 Intel Mac with AMD GPU | High | Critical | **Mitigated by Explicit CPU Pin** |
| **TR-03** | Dependency Conflict | `accelerate>=0.33.0` & `cached-path` Requirement vs PyTorch 2.2.2 | High | High | **Mitigated by Phase 0.2 Audit**|
| **TR-04** | System Integrity | Accidental Modification of macOS System Python 3.9.6 | Low | Critical | **Mitigated by Isolated Environment**|
| **TR-05** | Memory & OS Stability | Unknown Peak RAM Consumption during CPU Inference | Medium | High | **Mitigated by Profiling Gate** |
| **TR-06** | Acoustic & Quality | Voice Similarity Decay Due to Reference Audio Artifacts | High | High | **Mitigated by Audio Pipeline** |
| **TR-07** | Dependency Security | Hardcoded CUDA Calls in Remote Model Implementation | Medium | High | **Mitigated by Code Audit** |
| **TR-08** | Linguistic Processing | Telugu Unicode Conjunct & Number Pronunciation Failure | Medium | Medium | **Mitigated by Normalizer** |

---

## 3. Deep-Dive Risk Analysis & Engineering Mitigations

### TR-01: High CPU Inference Latency on Intel Core i7-9750H
* **Empirical Status:** `[UNVERIFIED ESTIMATE]`  
  CPU inference latency has not yet been measured on this specific Intel Core i7-9750H. Literature estimates (~2.0 to 5.0+ RTF) must not be treated as measured performance.
* **Phase 1.0 Verification Protocol:** Phase 1.0 will record:
  1. `torch.get_num_threads()` (ensuring thread pool equals 6 physical cores).
  2. `torch.get_num_interop_threads()`.
  3. Continuous per-core CPU utilization via `psutil`.
  4. Wall-clock generation time.
  5. Audio duration and exact calculated RTF.

### TR-02: Hardware Acceleration Incompatibility (AMD Radeon Pro 5300M)
* **Risk:** The target Intel Mac environment is CPU-only for PyTorch. The AMD GPU cannot be used with PyTorch MPS.
* **Mitigation:** Single-process execution strictly enforcing `device="cpu"`. All inference pipelines and wrappers must explicitly pass `device="cpu"` to prevent any attempt to dispatch onto unsupported GPU backends.

### TR-03: Dependency Conflict Resolution
* **Risk:** Incompatible package combinations between PyTorch 2.2.2, transformers, accelerate, and cached-path.
* **Mitigation:** Complete resolver verification was executed via `pip install --dry-run -r requirements.txt`. All 23 direct dependencies resolved with exit code 0. Zero C/Rust compilations are required.

### TR-04: System Python Integrity
* **Risk:** Modifying the macOS system Python (`/usr/bin/python3`, Python 3.9.6).
* **Mitigation:** Isolated Homebrew `python@3.10` (`/usr/local/bin/python3.10`) compiled with PGO. Local virtual environment `.venv` created strictly in `<REPO_ROOT>/.venv`. System Python 3.9.6 verified completely untouched.

### TR-05: Unknown Peak RAM Consumption
* **Risk:** Out-of-memory crashes or aggressive swap thrashing on 16 GB unified/system RAM.
* **Mitigation:** Memory profiling gate in Phase 1.0. Resident Set Size (RSS) will be continuously tracked during model loading and iterative flow matching.

### TR-06: Reference Audio Duration & Preprocessing
* **Risk:** Hallucinations or truncation due to audio length mismatches.
* **Mitigation:** Source code inspection of `f5_tts/infer/utils_infer.py` confirmed that reference audio is automatically evaluated and clipped if it exceeds 12 seconds (`aseg[:12000]`), with optimal input between 6 and 12 seconds.

### TR-07: Hardcoded CUDA Calls in Remote Model Implementation
* **Risk:** Broken execution due to `.cuda()` or CUDA-exclusive APIs.
* **Mitigation:** Static audit revealed `torch.cuda.empty_cache()` in `utils_infer.py:235` and CUDA seeding in `model/utils.py:23-26`. In PyTorch CPU binary builds, these calls are safe no-ops when `device="cpu"` is passed.

### TR-08: Telugu Number & Phonetic Pronunciation
* **Risk:** Numbers synthesized as English digits or failing to normalize.
* **Mitigation:** Source audit confirmed `indic-numtowords` is actively called via `num2vec(gen_text, lang='te')` in `infer_process()`, ensuring full Indian-number-to-Telugu-words expansion.
