# Personal Voice Studio — Phase 1.0 Stage 4 Vocos Compatibility & Retrieval Preflight Report
**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Project Owner:** Krupakar  
**Lead Architect:** ChatGPT  
**Implementation Engineer:** Gemini Hydrogen Medium via Antigravity  
**Date:** November 27, 2026  
**Workspace:** `<REPO_ROOT>`  
**Status:** **READ-ONLY PREFLIGHT COMPLETE — AWAITING AUTHORIZATION TO DOWNLOAD VOCOS**

---

## 1. Executive Summary & Fact vs. Assumption Classification

This read-only preflight verifies the exact neural vocoder required by the local `SPRING_F5` inference pipeline (`src/SPRING_F5`).

* **Verified Facts:**
  * `SPRING_F5` uses `charactr/vocos-mel-24khz` (`config.yaml` + `pytorch_model.bin`) with `sample_rate=24000`, `n_fft=1024`, `hop_length=256`, `n_mels=100`.
  * Authoritative Hugging Face revision: `0feb3fdd929bcd6649e0e7c5a688cf7dd012ef21` (matching `F5TTS_v1_Base_multilingual.yaml:42`).
  * Exact download size from Hugging Face metadata: `54,366,452` bytes (`51.85 MiB` / `54.37 MB` decimal), correcting the earlier unverified `~33.50 MB` estimate.
  * `pytorch_model.bin` has authoritative `lfs.sha256 = 97ec976ad1fd67a33ab2682d29c0ac7df85234fae875aefcc5fb215681a91b2a`.
  * License: **MIT** (`license: mit`).
  * Installed `vocos==0.1.0` in `.venv` is fully compatible with `config.yaml`, `utils_infer.py:load_vocoder()`, and `CFM` output dimensions without any dependency changes.
  * `VocosBackbone` + `ISTFTHead` total learnable parameters (verified on `torch.device("meta")`): `13,531,650` (`51.62 MiB` FP32).
* **Assumptions / Estimates:**
  * Vocos steady-state CPU RAM footprint (`~52–60 MiB`) and transient `torch.load` peak (`~104–120 MiB`) are theoretical estimates derived from parameter size until Vocos weights are actually downloaded and loaded.

---

## 2. Local Source References & Configuration Parity

Inspected `src/SPRING_F5`:
1. `f5_tts/infer/utils_infer.py:47-52`:
   * `target_sample_rate = 24000`, `n_mel_channels = 100`, `hop_length = 256`, `win_length = 1024`, `n_fft = 1024`, `mel_spec_type = "vocos"`.
2. `f5_tts/infer/utils_infer.py:103-128` (`load_vocoder`):
   * Expects `vocoder_name="vocos"`.
   * If `is_local=True`, reads `{local_path}/config.yaml` and `{local_path}/pytorch_model.bin`.
   * If `is_local=False`, calls `hf_hub_download(repo_id="charactr/vocos-mel-24khz", ...)` without pinning `revision`.
   * Instantiates `Vocos.from_hparams(config_path)` and loads weights with `torch.load(model_path, map_location="cpu", weights_only=True)`.
3. `f5_tts/configs/F5TTS_v1_Base_multilingual.yaml:34-42`:
   * `target_sample_rate: 24000`, `n_mel_channels: 100`, `hop_length: 256`, `win_length: 1024`, `n_fft: 1024`, `mel_spec_type: vocos`.
   * Explicitly references Hugging Face snapshot `0feb3fdd929bcd6649e0e7c5a688cf7dd012ef21` of `charactr/vocos-mel-24khz`.

---

## 3. Vocos Architecture, Mel Parameters & Checkpoint Format

Inspected remote `config.yaml` at revision `0feb3fdd929bcd6649e0e7c5a688cf7dd012ef21`:

| Component | Class | Configuration | Meta-Device Parameters |
| :--- | :--- | :--- | :---: |
| **Feature Extractor** | `vocos.feature_extractors.MelSpectrogramFeatures` | `sample_rate=24000`, `n_fft=1024`, `hop_length=256`, `n_mels=100`, `padding="center"` | `0` learnable (mel filterbank buffer only) |
| **Backbone** | `vocos.models.VocosBackbone` | `input_channels=100`, `dim=512`, `intermediate_dim=1536`, `num_layers=8` | `13,005,312` |
| **Head** | `vocos.heads.ISTFTHead` | `dim=512`, `n_fft=1024`, `hop_length=256`, `padding="center"` | `526,338` |
| **Total** | `vocos.Vocos` | Expected checkpoint: `pytorch_model.bin` (PyTorch `state_dict`, safe under `weights_only=True`) | **`13,531,650`** (`51.62 MiB` FP32) |

All mel parameters (`sample_rate=24000`, `n_mels=100`, `n_fft=1024`, `hop_length=256`) match `SPRING_F5` (`CFM` + `MelSpec`) identically.

---

## 4. Authoritative Source, Revision, Checksums & License

Queried via `huggingface_hub.HfApi().model_info("charactr/vocos-mel-24khz", files_metadata=True)` (read-only):

* **Repository:** `charactr/vocos-mel-24khz`
* **Immutable Revision (`sha`):** `0feb3fdd929bcd6649e0e7c5a688cf7dd012ef21`
* **License:** **MIT** (`license: mit` in `cardData` and `README.md`) — permissive for private personal use and modification.
* **Required Files:**

| Filename | Size (Bytes) | LFS / Hash Metadata |
| :--- | :---: | :--- |
| `config.yaml` | `461` | Non-LFS; `blob_id = 538262138a8b43863802f279909f26ec31c766b3` (remote SHA256 unavailable) |
| `pytorch_model.bin` | `54,365,991` | LFS `sha256 = 97ec976ad1fd67a33ab2682d29c0ac7df85234fae875aefcc5fb215681a91b2a`; `blob_id = 1e837026c9a3bb538af2c093041587f3d565f12a` |

---

## 5. Disk, RAM & Initialization Analysis

### 5.1. Download & Disk Requirements
* **Total Download Size:** `54,366,452` bytes (`51.85 MiB` / `54.37 MB` decimal).
* **Available Host Disk Space:** `247Gi` free on `/System/Volumes/Data` (more than adequate).

### 5.2. CPU RAM Estimate Alongside `CFM/DiT`
* **Measured `CFM/DiT` Steady-State RSS (Stage 3):** `1,701.07 MB` (`1.66 GiB`), with `6.22 GB` system RAM remaining available.
* **Estimated Vocos Load (Theoretical):** `~52 MiB` steady-state (`~104–120 MiB` transient during `torch.load` + `load_state_dict` prior to `del state_dict`).
* **Estimated Combined Steady-State RSS:** `~1.75–1.80 GB`, well within available physical RAM.

### 5.3. Package Compatibility, Automatic Downloads & Pipeline Connection
* **Package Compatibility (`vocos==0.1.0`):** Inspected `Vocos.from_hparams()` and `Vocos.decode()` directly inside `.venv`. Both signatures and behaviors match `utils_infer.py:117-127, 535` without any package changes.
* **Automatic Download Risks:**
  * `config.yaml` uses `MelSpectrogramFeatures` (not `EncodecFeatures`), so the `EncodecFeatures` branch (`utils_infer.py:122`) is **not** triggered and `encodec` will not download external weights.
  * Calling `load_vocoder(..., is_local=False)` triggers an unpinned `hf_hub_download` at runtime. To maintain strict revision pinning and offline execution, Stage 5/retrieval should download `config.yaml` and `pytorch_model.bin` explicitly from revision `0feb3fdd929bcd6649e0e7c5a688cf7dd012ef21` into a local directory and load with `is_local=True`.
* **Pipeline Connection (`utils_infer.py:525-545`):**
  1. `CFM.sample(...)` returns `generated` mel-spectrograms of shape `(B, L_total, 100)`.
  2. `infer_batch_process` slices off the reference prompt frames (`generated[:, ref_audio_len:, :]`), casts to `torch.float32`, and permutes to `(B, 100, L_gen)`.
  3. `vocoder.decode(generated)` passes `(B, 100, L_gen)` through `VocosBackbone` and `ISTFTHead` (`torch.istft` with `n_fft=1024, hop_length=256`) to produce a 24 kHz waveform `(B, T)`.
  4. `utils_infer.py` rescales RMS if `rms < target_rms`, converts to 1D NumPy `float32`, and cross-fades multi-batch chunks.

---

## STOP CONDITION

Phase 1.0 Stage 4 read-only Vocos preflight is complete. Zero weights were downloaded, zero packages were modified, and no inference or audio generation was executed.  
**Stopped. Awaiting Project Owner authorization before downloading Vocos.**
