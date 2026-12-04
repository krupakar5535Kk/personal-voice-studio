# Personal Voice Studio — Phase 1.0 Stage 2 Checkpoint Inspection & EMA Extraction Report
**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Project Owner:** Krupakar  
**Lead Architect / Technical Reviewer:** ChatGPT  
**Implementation Engineer:** Gemini Hydrogen Medium via Antigravity  
**Date:** November 27, 2026  
**Workspace:** `<REPO_ROOT>`  
**Status:** **STAGE 2 COMPLETE & VERIFIED — STOPPED BEFORE STAGE 3**

---

## 1. Original Checkpoint Integrity (Pre-Execution Check)

* **Source File:** `src/SPRING_F5/checkpoints/model_170000.pt`
* **Existence Verified:** `True`
* **Exact File Size:** `5,401,308,398` bytes (Matches expected `5,401,308,398` bytes)
* **Recalculated SHA256:**  
  `6824673c8b5e570b2f5ef231e19be2f9e756cfccddee63650ed96f77510092ba`  
  (Exact match with Stage 1 recorded SHA256)
* **Pre-Existing Extraction Check:** Confirmed `src/SPRING_F5/checkpoints/model_170000_ema.safetensors` did not exist prior to extraction.

---

## 2. Resource Availability (Before, During, and After)

| Phase / Measurement Point | System Available RAM | Process RSS | Disk Available (`/System/Volumes/Data`) |
| :--- | :---: | :---: | :---: |
| **Pre-Execution Check** | `5.25 GB` / `16.00 GB` (`67.2%` used) | — | `250Gi` (`187Gi` used, 43%) |
| **Before `torch.load()`** | `5.28 GB` | `153.47 MB` | `250Gi` |
| **After `torch.load(weights_only=True)`** | `3.12 GB` | `699.51 MB` | `250Gi` |
| **During Extraction + Full Verification** | `5.52 GB` | `2,777.30 MB` | `247Gi` (`188Gi` used, 44%) |

---

## 3. Safe Deserialization Result

* **Command:** `torch.load("src/SPRING_F5/checkpoints/model_170000.pt", map_location="cpu", weights_only=True)`
* **Result:** **SUCCEEDED** in `10.33s` with zero errors.
* **Security Compliance:** Unrestricted pickle deserialization (`weights_only=False`) was **never** used, and `trust_remote_code=True` was **never** used.

---

## 4. Checkpoint Structure

Top-level keys of `model_170000.pt`:

| Top-Level Key | Type | Summary |
| :--- | :---: | :--- |
| `model_state_dict` | `dict` | `364` parameter tensors (`transformer.*`) |
| `optimizer_state_dict` | `dict` | `2` keys (`state`, `param_groups`) — training artifact |
| `ema_model_state_dict` | `dict` | `366` tensors (`initted`, `step`, and `364` `ema_model.transformer.*` tensors) |
| `scheduler_state_dict` | `dict` | `4` keys (`_milestones`, `last_epoch`, `_last_lr`, `_schedulers`) — training artifact |
| `update` | `int` | `170000` |

---

## 5. EMA Tensor Inventory

Inspection of `ema_model_state_dict`:
* **Total Keys:** `366` (All `366` entries are PyTorch tensors; `0` non-tensor objects).
* **Dtype Distribution:**
  * `torch.float32`: `364` parameter tensors
  * `torch.bool`: `1` scalar tensor (`initted`, shape `()`)
  * `torch.int64`: `1` scalar tensor (`step`, shape `()`)
* **Total Raw EMA Tensor Storage:** `1,350,165,017` bytes (`1.2574 GiB` / `1,287.62 MiB`).
* **Cleaned Model Parameter Storage (364 `float32` tensors):** `1,350,165,008` bytes (`337,541,252` parameters).
* **Representative Tensor Samples:**
  * First parameter tensors: `ema_model.transformer.time_embed.time_mlp.0.weight` `(1024, 256) float32`, `ema_model.transformer.text_embed.text_embed.weight` `(3414, 512) float32`
  * Last parameter tensors: `ema_model.transformer.norm_out.linear.weight` `(2048, 1024) float32`, `ema_model.transformer.proj_out.weight` `(100, 1024) float32`

---

## 6. Model Parameter Compatibility Results (Meta-Device Skeleton)

Evaluated against a `torch.device("meta")` skeleton of `CFM(DiT(dim=1024, depth=22, heads=16, ff_mult=2, text_dim=512, conv_layers=4, text_num_embeds=3413, mel_dim=100, text_mask_padding=True))` using `src/SPRING_F5/checkpoints/vocab.txt` (`vocab_size=3413`):

* **Expected Model Skeleton Keys:** `364` (`337,541,252` parameters)
* **Cleaned EMA Keys (`ema_model.` stripped, `initted`/`step` excluded):** `364` (`337,541,252` parameters)
* **Shape Compatibility:** `364 / 364` exact shape matches
* **Dtype Compatibility:** `364 / 364` exact `torch.float32` dtype matches

### 6.1. Architectural Import Coupling Observation (`wandb`)
During meta-device skeleton import, `f5_tts/model/__init__.py:5` unconditionally imports `from f5_tts.model.trainer import Trainer`, and `trainer.py:9` imports `wandb` (a training-only dependency excluded from our inference environment). For this read-only inspection without modifying `src/SPRING_F5`, `f5_tts.model.trainer` was stubbed in `sys.modules` in memory. This coupling should be handled in our inference wrapper or a future authorized patch.

---

## 7. Missing / Unexpected Key & Loader Compatibility Analysis

* **Missing Keys:** `0` (`[]`)
* **Unexpected Keys:** `0` (`[]`)
* **Shape Mismatches:** `0` (`[]`)
* **Dtype Mismatches:** `0` (`[]`)
* **Documented Mel-Filterbank Exclusions (`mel_spec.mel_stft.mel_scale.fb`, `mel_spec.mel_stft.spectrogram.window`):** Neither key is present in `ema_model_state_dict`, and neither is persistent in the `CFM` skeleton (`[]` excluded).
* **Compatibility with `utils_infer.py:207-235`:** Stripping the `ema_model.` prefix and excluding `initted` and `step` makes `model_170000_ema.safetensors` compatible with **both** `use_ema=True` (where `k.replace("ema_model.", "")` is a safe no-op) and `use_ema=False` (where `load_checkpoint` loads `checkpoint["model_state_dict"]` directly).

---

## 8. Safetensors Extraction Result

* **Output File:** `src/SPRING_F5/checkpoints/model_170000_ema.safetensors`
* **Extraction Method:** `safetensors.torch.save_file` written first to `model_170000_ema.safetensors.tmp`, verified, and atomically finalized via `os.replace`.
* **Tensor Count:** `364` contiguous `torch.float32` tensors (`337,541,252` parameters)
* **Output File Size:** `1,350,209,776` bytes (`1.2575 GiB` / `1,287.66 MiB`)
* **Output SHA256:**  
  `f73b3778781f61157063d9fa9a887e9547c0ebff5ccd474c1e7b08d8880ec695`

---

## 9. Exact Tensor Equality Verification

Reloaded `model_170000_ema.safetensors` using the official `safetensors.torch.load_file(..., device="cpu")` loader:
* **Key Set Equality:** `364 / 364` keys match identically.
* **Shape & Dtype Equality:** `364 / 364` shapes and `torch.float32` dtypes match identically.
* **Total Tensor Storage Verified:** `1,350,165,008` bytes.
* **Tensor-Value Equality:** `364 / 364` tensors passed `torch.equal(extracted, source)` with zero discrepancies.

---

## 10. Original Checkpoint Preservation

* `src/SPRING_F5/checkpoints/model_170000.pt` remains intact and unmodified (`5,401,308,398` bytes).

---

## 11. Final Disk Usage

* **Filesystem:** `/System/Volumes/Data` (`466Gi` total)
* **Used / Available:** `188Gi` used, `247Gi` available (`44%` capacity)

---

## 12. Environment Integrity & Package Count Reconciliation

### 12.1. Resolution of `71` vs. `89` Package Count Discrepancy
Read-only comparison against `requirements.txt` and `.venv/bin/pip freeze` resolves the earlier reporting discrepancy:
* `requirements.txt` specifies `29` direct pinned requirements (`28` in Category A + `1` in Category B).
* Pip resolved `60` transitive sub-dependencies alongside those `29` direct requirements, yielding **`89` total installed packages** in `.venv/bin/pip freeze`.
* Both the original Phase 0.2 dry-run `Would install ...` output and `.venv/bin/pip freeze` have consistently contained **89 packages**; the earlier "71 packages" figure in Phase 0.2/1.0 prose was a narrative miscount. Zero packages were added, upgraded, downgraded, or removed.

### 12.2. Safeguards Confirmed
* **`.venv` (`Python 3.10.22`):** `89` `pip freeze` entries, unchanged; `requirements.txt` unchanged.
* **System Python:** `/usr/bin/python3 --version` remains `Python 3.9.6`.
* **Cloned Repository (`src/SPRING_F5`):** `git -C src/SPRING_F5 status -s` shows only `?? checkpoints/`; commit `c5efea95143503e8571b739a95972c65740e7946` intact (tracked `.pyc` files touched during meta-device import were restored via `git checkout -- "*.pyc"`).
* **No Inference / No Extra Downloads:** Zero trained weights loaded into `CFM` or `DiT`, zero forward passes executed, zero audio generated, and zero Vocos/Whisper/other models downloaded.

---

## STOP CONDITION

Phase 1.0 Stage 2 is complete and verified. **Stopped prior to Stage 3.**  
Awaiting Lead Architect review and explicit Project Owner authorization before proceeding to model loading or speech generation.
