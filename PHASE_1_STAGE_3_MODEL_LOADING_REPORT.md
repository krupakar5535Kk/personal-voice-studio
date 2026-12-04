# Personal Voice Studio — Phase 1.0 Stage 3 CPU Model Loading Report
**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Project Owner:** Krupakar  
**Lead Architect / Technical Reviewer:** ChatGPT  
**Implementation Engineer:** Gemini Hydrogen Medium via Antigravity  
**Date:** November 27, 2026  
**Workspace:** `<REPO_ROOT>`  
**Status:** **STAGE 3 COMPLETE & VERIFIED — STOPPED BEFORE STAGE 4 / INFERENCE**

---

## 1. Executive Validation Summary

| # | Validation Item | Result / Measurement |
| :---: | :--- | :--- |
| 1 | **Architecture Construction** | **PASS** (`CFM(DiT)` constructed on `cpu` with `vocab_size=3413`) |
| 2 | **Safetensors Integrity** | **PASS** (`1,350,209,776` bytes; SHA256 exact match) |
| 3 | **EMA Weight Loading** | **PASS** (`safetensors.torch.load_file(..., device="cpu")` + `load_state_dict`) |
| 4 | **Strict Parameter Matching** | **PASS** (`strict=True`) |
| 5 | **Missing Parameters** | `0` (`[]`) |
| 6 | **Unexpected Parameters** | `0` (`[]`) |
| 7 | **Shape & Dtype Mismatches** | `0` (All parameters `torch.float32`) |
| 8 | **Total Model Parameters** | `337,541,220` parameters (`4,194,337` buffers) |
| 9 | **Model Construction Duration** | `3.1137s` (measured) |
| 10 | **Weight-Loading Duration** | `0.5797s` total (`0.0775s` Safetensors read + `0.5023s` `load_state_dict`) (measured) |
| 11 | **Process RSS (Before / Peak / After)** | `484.39 MB` (before) $\to$ `1,699.84 MB` (construct) $\to$ `2,988.70 MB` (peak with dict) $\to$ `1,701.07 MB` (after GC) |
| 12 | **System Available Memory (Before / After)** | `6.89 GB` (before construct) $\to$ `6.22 GB` (after construct / load / GC) |
| 13 | **CPU Device Confirmation** | Parameter devices: `['cpu']`; Buffer devices: `['cpu']`; `torch.cuda.is_available() == False` |
| 14 | **Memory Pressure / Swap / Errors** | Normal memory pressure (`69%` system-wide free pre-check); Swap `6.17 GB -> 6.49 GB` (`+0.32 GB`); zero errors |

---

## 2. Pre-Execution Safety Checks

### 2.1. Environment & Safetensors Verification
Executed in `<REPO_ROOT>` using `.venv/bin/python` (`Python 3.10.22`):
* **Safetensors Path:** `src/SPRING_F5/checkpoints/model_170000_ema.safetensors` (`Exists: True`)
* **Exact File Size:** `1,350,209,776` bytes (`1.2575 GiB`)
* **Verified SHA256:** `f73b3778781f61157063d9fa9a887e9547c0ebff5ccd474c1e7b08d8880ec695` (**Exact Match**)

### 2.2. Pre-Execution Memory Estimate vs. Host Capacity
* **Theoretical Pre-Load Estimate:** $\approx 1.26\text{ GiB}$ (`CFM(DiT)` FP32 parameters) + $\approx 1.26\text{ GiB}$ (`load_file()` tensor dict during `load_state_dict()`) + $\approx 0.15\text{–}0.35\text{ GB}$ runtime $\approx 2.7\text{–}2.9\text{ GB}$ transient peak, settling to $\approx 1.4\text{–}1.7\text{ GB}$ after `del state_dict`.
* **Host Capacity Before Execution:**
  * `psutil.virtual_memory()`: `16.00 GB` total, `6.27 GB` available (`60.8%` used) at pre-check (`6.89 GB` available immediately prior to model construction).
  * `memory_pressure`: `System-wide memory free percentage: 69%` (normal).
  * `sysctl vm.swapusage`: `total = 7168.00M  used = 5430.75M  free = 1737.25M`.
* **Go Decision:** Available physical memory (`6.27–6.89 GB`) comfortably exceeded the estimated transient requirement (`2.7–2.9 GB`).

---

## 3. Model Construction & Weight Loading Evidence

### 3.1. Commands Executed
1. Pre-execution integrity and memory check:
   ```bash
   pwd && .venv/bin/python -u -c '<sha256 + psutil check>' && memory_pressure | tail -n 5 && sysctl vm.swapusage
   ```
2. CPU model construction, strict Safetensors loading, and telemetry capture:
   ```bash
   .venv/bin/python -u -c '
   # Stub f5_tts.model.trainer in sys.modules (avoids training-only wandb import without modifying src/SPRING_F5)
   # Construct CFM(DiT(dim=1024, depth=22, heads=16, ff_mult=2, text_dim=512, conv_layers=4, text_num_embeds=3413, mel_dim=100, text_mask_padding=True)).to("cpu")
   # state_dict = load_file("src/SPRING_F5/checkpoints/model_170000_ema.safetensors", device="cpu")
   # model.load_state_dict(state_dict, strict=True); model.eval()
   '
   ```

### 3.2. Measured Results vs. Theoretical Estimates
* **Architecture Construction Time (Measured):** `3.1137s`
* **Safetensors Read + `load_state_dict(strict=True)` Time (Measured):** `0.5797s` (`0.0775s` file read + `0.5023s` state application)
* **Transient Peak RSS (Measured):** `2,988.70 MB` (`2.92 GiB`) — closely aligned with the pre-load theoretical estimate (`2.7–2.9 GB`).
* **Steady-State RSS After `del state_dict; gc.collect()` (Measured):** `1,701.07 MB` (`1.66 GiB`) — closely aligned with the theoretical estimate (`1.4–1.7 GB`).

---

## 4. Findings, Limitations & Safeguards

### 4.1. Source Import Coupling Limitation (`wandb`)
* **Observed Behavior:** Importing `f5_tts.model.cfm` or `f5_tts.model.backbones.dit` triggers `src/SPRING_F5/f5_tts/model/__init__.py:5`, which unconditionally executes `from f5_tts.model.trainer import Trainer` (`trainer.py:9` imports `wandb`, a training-only package excluded from our inference manifest).
* **Stage 3 Handling:** Without modifying `src/SPRING_F5` or installing `wandb`, the Stage 3 test runner stubbed `f5_tts.model.trainer` in `sys.modules` in memory. No source files were modified, and this coupling should be addressed cleanly in the future inference wrapper or an authorized patch.

### 4.2. Safeguards & Prohibitions Verified
* **No Inference / No Downloads:** Zero forward passes, zero `CFM.sample()` calls, zero audio generated, and zero Vocos, Whisper, IndicF5, or Hugging Face downloads occurred.
* **No Unrestricted Deserialization:** `trust_remote_code=True` and `weights_only=False` were never used.
* **Environment & Repository Intact:**
  * `/usr/bin/python3 --version` remains `Python 3.9.6`.
  * `.venv/bin/pip freeze | wc -l` remains `89`.
  * `git -C src/SPRING_F5 status -s` shows only `?? checkpoints/` (regenerated `.pyc` files were restored via `git checkout -- "*.pyc"`).
  * Original `model_170000.pt` and `model_170000_ema.safetensors` remain unmodified.

---

## 5. Stage 3 Technical Reconciliation (Read-Only Audit)

### 5.1. Reconciliation of the 32-Element Parameter vs. State-Dict Discrepancy

Read-only inspection of the `CFM(DiT)` meta-device skeleton (`named_parameters()`, `named_buffers()`, `state_dict()`) and the JSON header of `model_170000_ema.safetensors` (`safetensors.safe_open`) resolves the exact 32-element difference:

* **Total Elements in Cleaned EMA `state_dict` / `model_170000_ema.safetensors` (`364` tensors):** `337,541,252`
* **Total Elements in `model.parameters()` (`363` tensors):** `337,541,220`
* **Total Elements in `model.buffers()` (`3` tensors):** `4,194,337`

Breakdown of all `3` registered buffers in `CFM(DiT)`:

| Buffer Name | Shape | Elements (`numel`) | Dtype | Persistent (`in_state_dict`) | In `model_170000_ema.safetensors` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `transformer.rotary_embed.inv_freq` | `(32,)` | `32` | `torch.float32` | **Yes** (`True`) | **Yes** |
| `transformer.text_embed.freqs_cis` | `(8192, 512)` | `4,194,304` | `torch.float32` | No (`False`) | No |
| `mel_spec.dummy` | `()` | `1` | `torch.int64` | No (`False`) | No |

**Explicit Calculation:**
$$337,541,220\text{ (363 parameters)} + 32\text{ (1 persistent buffer: }\texttt{transformer.rotary\_embed.inv\_freq}\text{)} = 337,541,252\text{ (364 state\_dict tensors)}$$
$$4,194,337\text{ (total buffers)} = 32\text{ (persistent)} + 4,194,304\text{ (non-persistent)} + 1\text{ (non-persistent)}$$

* **Verification:** All `364` EMA tensors (`363` parameters + `1` persistent buffer) were loaded via `model.load_state_dict(state_dict, strict=True)` (`missing_keys=[]`, `unexpected_keys=[]`). Zero tensors were silently discarded, transformed, or excluded.

### 5.2. Memory & Swap Assessment (Measured vs. Estimated)

* **Swap Increase Timing (`+0.32 GB`):** Measured `psutil.swap_memory().used` rose from `6.17 GB` (`BEFORE_CONSTRUCT`) to `6.49 GB` (`AFTER_CONSTRUCT`), and remained flat at `6.49 GB` through `load_file`, `load_state_dict`, and `del state_dict; gc.collect()`. Thus, the `+0.32 GB` system-wide swap change occurred during the construction/OS background window, not during Safetensors weight loading.
* **Memory Pressure & Stability:** System-wide available RAM remained `6.22 GB` from `AFTER_CONSTRUCT` through `AFTER_DEL_DICT_GC` (measured), with `69%` system-wide memory free percentage measured prior to loading. Zero memory warnings, zero OOM kills, and zero process termination events occurred (`exit code 0`).
* **2,988.70 MB RSS Peak Composition:** Measured `[MEM AFTER_LOAD_WITH_DICT]` (`2,988.70 MB`) reflects the simultaneous residency of the instantiated `CFM(DiT)` model (`1,699.84 MB` RSS) and the temporary Safetensors `state_dict` (`~1,287.66 MiB`) prior to `del state_dict; gc.collect()`, after which RSS returned to `1,701.07 MB` (all measured values, distinct from the `2.7–2.9 GB` / `1.4–1.7 GB` pre-load theoretical estimates).

### 5.3. Failed `memory_pressure` Filter Command Explanation

* **Why `memory_pressure | grep -i "pressure"` exited with code `1`:** `memory_pressure` itself succeeded and output macOS VM statistics ending with `System-wide memory free percentage: 69%`. Because its output did not contain the substring `"pressure"`, `grep -i "pressure"` found zero matches and returned exit code `1`.
* **Alternative Commands That Succeeded (Exit Code `0`):**
  * `memory_pressure | head -n 15`: Measured VM page distribution (`Pages free: 61772`, `Pages active: 1262354`, `Pages inactive: 1480802`, `Swapins: 12419379`, `Swapouts: 13898820`).
  * `memory_pressure | tail -n 5`: Measured `System-wide memory free percentage: 69%`.
  * `sysctl vm.swapusage`: Measured system swap allocation (`total = 7168.00M  used = 5430.75M  free = 1737.25M`).

### 5.4. Final Integrity Confirmation

* **Original Checkpoint (`model_170000.pt`):** Unchanged (`5,401,308,398` bytes, `Nov 27 18:24`).
* **EMA Safetensors (`model_170000_ema.safetensors`):** Unchanged (`1,350,209,776` bytes, `Nov 27 18:37`).
* **Virtual Environment (`.venv`):** Remains at `89` `pip freeze` packages.
* **System Python (`/usr/bin/python3`):** Remains `Python 3.9.6`.
* **Source Repository (`src/SPRING_F5`):** Zero tracked files modified (`git -C src/SPRING_F5 status -s` shows only `?? checkpoints/`).
* **Models & Execution:** Zero Vocos, Whisper, or other models downloaded; zero inference or forward passes executed.

---

## STOP CONDITION

Phase 1.0 Stage 3 is complete and verified. **Stopped prior to inference, Vocos setup, or audio generation.**  
Awaiting Project Owner review and ChatGPT technical acceptance before proceeding.
