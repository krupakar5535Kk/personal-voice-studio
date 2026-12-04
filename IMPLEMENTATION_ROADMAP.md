# Personal Voice Studio — Implementation Roadmap
**Project:** Personal Voice Studio  
**Project Owner:** Krupakar  
**Target Hardware:** MacBook Pro 16" (Intel Core i7-9750H, 16 GB RAM, AMD Radeon Pro 5300M, macOS 26.6.2)  
**Workspace:** `<REPO_ROOT>`  
**Document Version:** 1.7.0 — Phase 0.2 Complete & Verified  
**Status:** Phase 0.2 Complete — Awaiting Phase 1.0 Authorization

---

## 1. Phase 0.2 Verification Summary (Stages 1 & 2)

This roadmap incorporates the empirical results from Phase 0.2 Stage 1 (source code audit) and Stage 2 (isolated environment & dependency resolution):

* **Python 3.10 Runtime (`[VERIFIED]`):** Homebrew formula `python@3.10` (version `3.10.22_1`) built successfully from source using Apple Clang 21.0.0 with Profile-Guided Optimization (PGO). Binaries are located at `/usr/local/bin/python3.10` and `/usr/local/Cellar/python@3.10/3.10.22_1/Frameworks/Python.framework/Versions/3.10/bin/python3.10`.
* **System Python Isolation (`[VERIFIED]`):** The macOS system Python at `/usr/bin/python3` (Python 3.9.6) remains completely untouched.
* **Source Repository Audit (`[VERIFIED]`):** Cloned `https://github.com/ArigalaAdarsh/SPRING_F5` via shallow clone (`--depth 1`, `GIT_LFS_SKIP_SMUDGE=1`) into `src/SPRING_F5` at commit `c5efea95143503e8571b739a95972c65740e7946`. Zero model weights were downloaded.
* **Dependency Resolver Checkpoint (`[VERIFIED]`):** Complete dry-run dependency resolution executed via `.venv/bin/pip install --dry-run -r requirements.txt`. All 23 direct dependencies and their transitive sub-dependencies resolved with exit code 0.
* **Compilation Avoidance (`[VERIFIED]`):** Zero C/C++ or Rust compilations will occur. All native binary dependencies (`torch`, `torchaudio`, `numpy`, `numba`, `llvmlite`, `cryptography`, `scipy`, `scikit-learn`, `cffi`, `soundfile`, `rjieba`, `safetensors`, `soxr`, `psutil`) resolve to official pre-built wheels matching Intel macOS (`x86_64` / `universal2`). Only `encodec` and `antlr4-python3-runtime` install from source, both being pure Python packages.
* **Hardware Acceleration & Execution Reality (`[CPU-ONLY ENVIRONMENT]`):** This Intel Mac environment is strictly CPU-only for PyTorch. PyTorch MPS acceleration cannot be used with the discrete AMD Radeon Pro 5300M GPU. Single-process execution explicitly enforces `device="cpu"`.

---

## 2. Verified Phase 0.2 Installation Manifest (`requirements.txt`)

The verified installation manifest for the isolated virtual environment (`.venv`) is structured below:

```text
# ==============================================================================
# PERSONAL VOICE STUDIO — RESOLVED INFERENCE MANIFEST (PHASE 0.2 CHECKPOINT)
# Target: Intel macOS x86_64 | Python 3.10.22 (.venv) | CPU-Only PyTorch 2.2.2
# ==============================================================================

# Core PyTorch Framework (Official PyTorch Project Wheels for Intel macOS)
torch==2.2.2
torchaudio==2.2.2
numpy==1.26.4

# Transformer & Acceleration Infrastructure
transformers==4.41.2
accelerate==0.33.0
safetensors==0.4.3
huggingface-hub==0.36.2

# Flow Matching, ODE Solver & DiT Architecture Modules
torchdiffeq==0.2.4
x-transformers==2.17.10
einops==0.8.0
ema-pytorch==0.8.2

# Vocoder & Neural Audio Decoding
vocos==0.1.0

# Audio Processing & Scientific Tooling (Pinned to ensure binary wheels on x86_64)
soundfile==0.12.1
librosa==0.10.2
numba==0.60.0
llvmlite==0.43.0
pydub==0.25.1
scipy==1.15.3
scikit-learn==1.7.2

# Tokenization, NLP & Multilingual Telugu Normalization
indic-numtowords==1.1.0
rjieba==0.2.1
pypinyin==0.51.0
unidecode==1.3.8

# Checkpoint Management & Configuration Parsing
cached-path>=1.8.10
cryptography==43.0.3
omegaconf==2.3.0
hydra-core==1.3.2
tqdm==4.66.4
```

---

## 3. Implementation Phasing & Validation Gates

```
+---------------------------------------------------------------------------------------------------------+
|                                        EXECUTION PHASING GATES                                          |
+---------------------------------------------------------------------------------------------------------+
| Phase 0.1: Initial Feasibility & Architecture Baseline               | [STATUS: COMPLETE]               |
+----------------------------------------------------------------------+----------------------------------+
| Phase 0.2: Isolated Environment & Dependency Resolution Checkpoint   | [STATUS: COMPLETE]               |
|   - Stage 1: Source & inference-path audit (SPRING_F5)               | [DONE - Commit c5efea9]          |
|   - Stage 2: Python 3.10 provision & pip dry-run resolver check      | [DONE - Exit code 0]             |
|   - Stage 3: Controlled package installation into .venv              | [DONE - Exit code 0 via PyPI]    |
|   - Stage 4: Basic import & CPU tensor verification                  | [DONE - Verified 16/16 packages] |
+----------------------------------------------------------------------+----------------------------------+
| Phase 1.0: Empirical Model Benchmark & Baseline Profiling            | [PLANNED - Weights downloaded]   |
+----------------------------------------------------------------------+----------------------------------+
| Phase 2.0: Core Inference Service & Audio Pipeline                   | [PLANNED]                        |
+----------------------------------------------------------------------+----------------------------------+
| Phase 3.0: Local UI & Studio Interface                              | [PLANNED]                        |
+----------------------------------------------------------------------+----------------------------------+
| Phase 4.0: Production Hardening, Quality & Privacy Closeout          | [PLANNED]                        |
+----------------------------------------------------------------------+----------------------------------+
```

---

## 4. Phase 0.2 Stage 3 & 4 Execution Results (`[VERIFIED]`)

Stage 3 and Stage 4 have been executed under Project Owner and Lead Architect authorization:

1. **Manifest Installation into `.venv` (`[DONE]`):**
   ```bash
   .venv/bin/python -m pip install -r requirements.txt
   ```
   * Result: Exit code 0. 71 packages installed via standard PyPI without replacing index URLs.
   * All binary dependencies matched pre-built wheels for Intel macOS (`x86_64` / `universal2`).
   * Zero native compilation occurred (only pure Python `encodec` and `antlr4-python3-runtime` sdist archives).
2. **Runtime Verification & Tensor Arithmetic (`[DONE]`):**
   * **Intermediate vs Final Validation History:**
     * *Attempt 1 (Task 636 - Canceled):* An initial verification run was canceled after observing an `AttributeError` caused by checking `cached_path.__version__` directly.
     * *Attempt 2 (Task 668 - Succeeded):* Unbuffered incremental import check verified all 16 target packages import without error.
     * *Attempt 3 (Task 692 - Succeeded):* Probed runtime device handling; established that PyTorch MPS cannot be used on this AMD GPU / Intel macOS environment.
     * *Final Validation (Succeeded - Exit Code 0):* Standardized verification using `importlib.metadata.version` successfully validated all 16 target packages.
   * All 16 key packages imported and operational: `torch`, `torchaudio`, `transformers`, `accelerate`, `torchdiffeq`, `x_transformers`, `vocos`, `librosa`, `soundfile`, `safetensors`, `cached_path`, `omegaconf`, `hydra`, `indic_numtowords`, `rjieba`, `psutil`.
   * `torch.cuda.is_available()` confirmed `False`.
   * **CPU-Only Execution Mode:** The target Intel Mac environment is CPU-only for PyTorch. PyTorch MPS cannot be used with the AMD GPU.
   * CPU tensor creation and $1024 \times 1024$ float32 matrix multiplication confirmed on device `cpu`.
   * CPU thread settings recorded as measured values: `torch.get_num_threads() = 6`, `torch.get_num_interop_threads() = 12`.
   * Host system diagnostics via `psutil`: 6 physical cores, 12 logical cores, 16.00 GB RAM (5.25 GB available).
3. **System Python Integrity (`[DONE]`):**
   * `/usr/bin/python3` confirmed completely unchanged at `Python 3.9.6`.
4. **Model Weight Quarantine (`[DONE]`):**
   * Verified exactly zero `.safetensors`, `.pt`, `.pth`, `.bin`, `.onnx`, or `.ckpt` model weight files exist in the workspace.
   * Source repository commit preserved at `c5efea95143503e8571b739a95972c65740e7946`.
