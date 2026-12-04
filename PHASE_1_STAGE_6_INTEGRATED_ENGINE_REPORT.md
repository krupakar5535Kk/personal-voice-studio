# Personal Voice Studio — Phase 1.0 Stage 6 Integrated Engine & First Audio Report
**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Project Owner:** Krupakar  
**Lead Architect:** ChatGPT  
**Implementation Engineer:** Gemini Hydrogen Medium via Antigravity  
**Date:** November 27, 2026  
**Workspace:** `<REPO_ROOT>`  
**Isolated Validation Script:** `<HOME_DIR>/.gemini/antigravity/brain/63903fcf-1917-42a3-9f84-38f74278e28c/scratch/stage6_validate.py`  
**Status:** **STAGE 6 COMPLETE & VERIFIED — STOPPED BEFORE UI / API / FURTHER STAGES**

---

## 1. Pre-Execution Environment Measurements

* **Workspace & Runtime:** `<REPO_ROOT>`, `.venv/bin/python` (`Python 3.10.22`), `vocos==0.1.0`
* **Host RAM (`psutil.virtual_memory()`):** `16.00 GB` total, `5.64 GB` available (`64.8%` used) at pre-check (`5.76 GB` available at script baseline)
* **Memory Pressure (`memory_pressure | tail -n 5`):** `System-wide memory free percentage: 69%` (normal)
* **Swap (`psutil.swap_memory()`):** `5.25 GB / 6.00 GB` (`87.6%`) at pre-check (`5.22 GB` at script baseline)
* **Disk Space (`df -h`):** `/System/Volumes/Data` `249Gi` available (`188Gi` used, `44%` capacity)

---

## 2. Checkpoint Integrity Verification

| Asset | Path | Size (Bytes) | SHA256 | Match |
| :--- | :--- | :---: | :--- | :---: |
| **EMA Safetensors** | `src/SPRING_F5/checkpoints/model_170000_ema.safetensors` | `1,350,209,776` | `f73b3778781f61157063d9fa9a887e9547c0ebff5ccd474c1e7b08d8880ec695` | **PASS** |
| **Vocos Weights** | `src/SPRING_F5/checkpoints/vocos-mel-24khz/pytorch_model.bin` | `54,365,991` | `97ec976ad1fd67a33ab2682d29c0ac7df85234fae875aefcc5fb215681a91b2a` | **PASS** |

---

## 3. Vocos Configuration Verification

Retrieved only `config.yaml` from `charactr/vocos-mel-24khz` at pinned revision `0feb3fdd929bcd6649e0e7c5a688cf7dd012ef21` into `src/SPRING_F5/checkpoints/vocos-mel-24khz/config.yaml`:
* **Exact Size:** `461` bytes (Expected `461` — **Match: `True`**)
* **Git Blob ID:** `538262138a8b43863802f279909f26ec31c766b3` (Expected `538262138a8b43863802f279909f26ec31c766b3` — **Match: `True`**)
* **Local SHA256:** `da9033922f969a47f0c160010226919e59f27761fd5066f3828d46de6650b0fc`

---

## 4. Model Initialization & Combined CPU Verification

### 4.1. `CFM/DiT` Initialization (`utils_infer.load_model`)
* **Status:** **PASS**
* **Weights Loaded:** `src/SPRING_F5/checkpoints/model_170000_ema.safetensors` (`use_ema=True`, `mel_spec_type="vocos"`, `vocab.txt` with `3,413` tokens, `ode_method="euler"`, `device="cpu"`)
* **Initialization Duration:** `3.3332s` (measured)
* **Devices:** `['cpu']` (all parameters and buffers)

### 4.2. `Vocos` Initialization (`utils_infer.load_vocoder`)
* **Status:** **PASS**
* **Loaded From Local Path:** `src/SPRING_F5/checkpoints/vocos-mel-24khz` (`is_local=True`, `device="cpu"`, zero network calls)
* **Initialization Duration:** `0.5621s` (measured)
* **Learnable Parameters:** `13,531,650`
* **Devices:** `['cpu']` (all parameters and buffers)

### 4.3. Combined CPU & Tensor Compatibility Verification
* **Combined Initialization Confirmed:** Both `CFM/DiT` and `Vocos` resident simultaneously on `cpu` (`torch.cuda.is_available() == False`; `torch.get_num_threads() = 6`, `torch.get_num_interop_threads() = 12`).
* **CFM-to-Vocos Tensor Connection Check:** Dummy mel tensor `(1, 100, 10)` (`torch.float32`, `cpu`) decoded via `vocoder.decode()` to `(1, 2304)` (`torch.float32`, `cpu`).

---

## 5. Reference Audio Fixtures & Controlled Generation Results

### 5.1. Local Reference Fixtures Used
Verified existing fixtures inside `src/SPRING_F5` (no external audio downloaded):
1. **English Reference:** `src/SPRING_F5/f5_tts/infer/examples/basic/basic_ref_en.wav` (`WAV PCM_16`, `24,000 Hz`, `1` ch, `5.333s`)  
   *Transcript (`basic.toml`):* `"Some call me nature, others call me mother nature."`
2. **Telugu Reference:** `src/SPRING_F5/prompt_audios/example1_te.wav` (`WAV PCM_16`, `24,000 Hz`, `1` ch, `6.251s`)  
   *Transcript (`README.md:37`):* `"వందేభారత్ రైలు ఆధునిక భారతదేశం యొక్క వైభవోపేతమైన చిత్రాలలో ఒకటిగా ఉంది"`

### 5.2. Controlled Audio Generation Results (Measured)

| Test | Language (`lang`) | Generated Text | Wall-Clock Time | Audio Duration | CPU RTF | Output WAV Path |
| :--- | :---: | :--- | :---: | :---: | :---: | :--- |
| **English** | `en` | `"Hello, this is a local CPU voice test."` | `176.98s` | `3.605s` | `49.09x` | `outputs/stage6/stage6_en_test.wav` |
| **Telugu** | `te` | `"నమస్కారం, ఇది మన లోకల్ వాయిస్ స్టూడియో పరీక్ష."` | `217.17s` | `3.872s` | `56.09x` | `outputs/stage6/stage6_te_test.wav` |

### 5.3. Generated WAV Technical Properties (Verified via `soundfile` & `numpy`)

| Output File | File Size | Format / Subtype | Sample Rate | Channels | Frames | Duration | RMS | Peak |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `outputs/stage6/stage6_en_test.wav` | `173,100` B | `WAV / PCM_16` | `24,000 Hz` | `1` | `86,528` | `3.605s` | `0.15979` | `1.00000` |
| `outputs/stage6/stage6_te_test.wav` | `185,900` B | `WAV / PCM_16` | `24,000 Hz` | `1` | `92,928` | `3.872s` | `0.01607` | `0.16922` |

*Note:* Perceptual listening / human MOS quality evaluation has not been performed; technical verification confirms non-empty, non-silent 24 kHz PCM_16 WAV files.

---

## 6. Memory, Swap & Timing Summary (Measured)

| Checkpoint / Phase | Process RSS | System Available RAM | System Swap Used |
| :--- | :---: | :---: | :---: |
| **Script Baseline** | `462.34 MB` | `5.76 GB` | `5.22 GB` |
| **After `CFM/DiT` Load (`3.3332s`)** | `1,719.78 MB` | `5.69 GB` | `5.22 GB` |
| **After `Vocos` Load (`0.5621s`)** | `1,813.18 MB` | `5.70 GB` | `5.22 GB` |
| **After English Generation (`176.98s`)** | `1,797.25 MB` | `5.73 GB` | `5.13 GB` |
| **After Telugu Generation (`217.17s`)** | `1,799.50 MB` | `5.75 GB` | `5.04 GB` |

* **Peak Measured RSS:** `1,813.18 MB` (`1.77 GiB`).
* **Swap Activity:** System swap decreased slightly (`5.22 GB -> 5.04 GB`, `-0.18 GB`); zero swap pressure or OOM events occurred.

---

## 7. Errors, Workarounds & Compatibility Findings

Because modifying `src/SPRING_F5` production source code or `.venv` dependencies is prohibited in Stage 6, `stage6_validate.py` surfaced and worked around three upstream source-level import/runtime issues **strictly via non-invasive in-memory shims**:

1. **`torch.xpu` AttributeError on PyTorch 2.2.2 (`utils_infer.py:42`):**
   * *Failure:* Initial run (`task-989`) failed with `AttributeError: module 'torch' has no attribute 'xpu'` because `utils_infer.py:42` calls `torch.xpu.is_available()`, which does not exist in PyTorch 2.2.2 (introduced in PyTorch 2.4+).
   * *In-Memory Workaround:* Added `torch.xpu = types.SimpleNamespace(is_available=lambda: False)` in `stage6_validate.py` prior to importing `utils_infer`.
2. **`matplotlib` Import in `utils_infer.py:16-21`:**
   * *Failure:* First run failed with `ModuleNotFoundError: No module named 'matplotlib'`, even though `matplotlib` is only used by `save_spectrogram()` (unused during inference).
   * *In-Memory Workaround:* Stubbed `matplotlib` and `matplotlib.pylab` in `sys.modules` inside `stage6_validate.py`.
3. **`f5_tts/model/__init__.py:5` Imports `Trainer` (`wandb`):**
   * *In-Memory Workaround:* Stubbed `f5_tts.model.trainer` in `sys.modules` inside `stage6_validate.py`.
4. **Whisper Guard:** `utils_infer.transcribe` was replaced in memory with a function raising `RuntimeError` to guarantee zero accidental Whisper downloads; both tests used explicit transcripts.
5. **Latency Observation:** CPU RTF was `49.09x` (English) and `56.09x` (Telugu) at default `nfe_step=32` on Intel Core i7-9750H (~3–3.6 minutes per ~3.7s clip). Future optimization (e.g., `nfe_step=16` vs `32` quality/speed trade-off) is deferred pending authorization.

---

## 8. Environment & Repository Integrity Confirmation

* **`.venv` & `requirements.txt`:** Unchanged (`89` `pip freeze` entries; zero packages installed, upgraded, or removed).
* **System Python:** `/usr/bin/python3 --version` remains `Python 3.9.6`.
* **`src/SPRING_F5` Tracked Source Files:** Unchanged (`git -C src/SPRING_F5 status -s` shows only `?? checkpoints/`; regenerated `.pyc` files were restored via `git checkout -- "*.pyc"`).
* **No Unauthorized Downloads:** Zero Whisper, IndicF5, or other models downloaded.

---

## STOP CONDITION

Phase 1.0 Stage 6 integrated engine validation and controlled English/Telugu CPU audio tests are complete.  
**Stopped. No UI, API, optimization, or further model downloads have been started.**  
Awaiting Project Owner and ChatGPT technical review.
