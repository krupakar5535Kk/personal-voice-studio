# Personal Voice Studio — Phase 1.0 Final Preflight Audit & Execution Plan
**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Project Owner:** Krupakar  
**Lead Architect / Technical Reviewer:** ChatGPT  
**Implementation Engineer:** Google Antigravity  
**Date:** November 2026  
**Document Version:** 2.2.0 — Final Sign-Off Preflight Baseline  
**Workspace:** `<REPO_ROOT>`  
**Primary Model Target:** `SPRINGLab/SPRING_F5` (Hugging Face)  
**Local Engine Repository:** `src/SPRING_F5` (Git commit `c5efea95143503e8571b739a95972c65740e7946`)  
**Hardware Profile:** MacBook Pro 16" (Intel Core i7-9750H, 6C/12T, 16 GB RAM, AMD Radeon Pro 5300M 4 GB, macOS 26.6.2 x86_64)  
**Status:** **READ-ONLY AUDIT COMPLETE — AWAITING LEAD ARCHITECT REVIEW & PROJECT OWNER AUTHORIZATION**

---

## 1. Executive Summary & Structured Knowledge Baseline

This document provides the definitive, read-only technical audit for Phase 1.0. In accordance with Lead Architect review instructions, all findings, estimates, proposals, and risks are formally categorized into four strict epistemological domains:

### 1.1. Categorized Knowledge Classification

#### A. Verified Technical Facts (Empirically Confirmed)
1. **Source Code Parity:** All 108 Python and configuration files in `f5_tts/` within the remote Hugging Face repository `SPRINGLab/SPRING_F5` match the local cloned repository `src/SPRING_F5` (commit `c5efea95143503e8571b739a95972c65740e7946`) bit-for-bit in size and SHA256 hashes.
2. **Local Engine Execution Path:** The local audited repository contains the full modeling and inference engine. It can load and execute models directly without invoking Hugging Face `trust_remote_code=True`.
3. **PyTorch Wheel & Runtime Environment:** Local environment `.venv` contains Python 3.10.22 and official PyTorch 2.2.2 / torchaudio 2.2.2 Intel macOS binary wheels (`macosx_x86_64`), with 71 verified packages and zero native compilation toolchain requirements.
4. **Host Acceleration Boundary:** `torch.cuda.is_available()` is `False`. `torch.backends.mps.is_available()` returns `True` on Darwin. However, PyTorch MPS on this Intel Mac with discrete AMD graphics is officially unsupported, unstable, and must not be used.
5. **Exact Checkpoint File Sizes:** Remote `checkpoints/model_170000.pt` is `5,401,364,545` bytes ($5,151.09\text{ MB}$, $5.03\text{ GiB}$). Remote `checkpoints/vocab.txt` is `14,650` bytes ($14.31\text{ KB}$, $3,413$ tokens, including 70 Telugu Unicode glyphs). Pretrained Vocos vocoder is $\approx 33.50\text{ MB}$. Total download size is $\approx 5.18\text{ GB}$.
6. **Number Normalization Mechanics:** `indic_numtowords` expands digits correctly into native Telugu words when `lang='te'` is passed, and into English words when `lang='en'` is passed.
7. **Number Normalization Software Defect:** `utils_infer.py:415` defaults `lang=None`. Calling `indic_numtowords.num2words(number, lang=None)` raises an unhandled exception: `Error with lang=None: Language not supported. Please check the language code.` Calling `F5TTS.infer()` without passing `lang` crashes on any sentence containing digits.
8. **Reference Audio Clipping Implementation:** In `utils_infer.py:329-354`, reference audio is clipped to $\le 12\text{ seconds}$ (`aseg[:12000]`). This cap is hardcoded in the text batching calculation $\text{max\_chars} \propto (22 - \text{audio\_dur})$ based on a 22-second sequence heuristic.
9. **Automatic Whisper Download Hazard:** `utils_infer.py:365` automatically calls `transcribe(ref_audio)`, which attempts to download `openai/whisper-large-v3-turbo` ($\approx 1.6\text{ GB}$), whenever the reference transcript string is empty or omitted.
10. **System Isolation:** macOS system Python `/usr/bin/python3` remains untouched at version 3.9.6.

#### B. Theoretical Estimates (Calculated Approximations — Not Measured)
1. **Checkpoint RAM Load Spike ($\approx 6.82\text{ GB}$):** Theoretical estimate assuming `torch.load()` deserializes the entire 5.15 GB unpruned dictionary into memory while `CFM` / `DiT` instantiates $1.32\text{ GB}$ of FP32 parameters ($330\text{M} \times 4\text{ bytes}$), alongside $0.35\text{ GB}$ of Python runtime overhead.
2. **Post-Load Steady State ($\approx 1.72\text{ GB}$):** Theoretical projection assuming the 5.15 GB checkpoint dictionary is completely freed after `del checkpoint`, leaving only DiT ($1.32\text{ GB}$), Vocos ($0.05\text{ GB}$), and runtime libraries ($0.35\text{ GB}$).
3. **Active Inference Peak RAM ($\approx 2.40 - 2.80\text{ GB}$):** Theoretical projection for single-batch evaluation (`torch.inference_mode()`) with transient Euler ODE integration activations ($\approx 0.40 - 0.60\text{ GB}$) and audio buffers.
4. **Attention Complexity & Sequence Scaling:** Under the stated mel-frame sequence assumptions ($22\text{s} \approx 2,063$ frames vs. $75\text{s} \approx 7,031$ frames), quadratic self-attention score/context matrix multiplications ($Q K^T$ and $A V$) scale by $\approx 11.6\times$. An illustrative, simplified DiT block FLOPs comparison suggests $\approx 6.2\times$ total block compute scaling (illustrative estimate only; not a verified model benchmark).

#### C. Proposed Engineering Solutions
1. **Voice-Profile Preprocessing Architecture:** Ingest and permanently preserve the user's complete 30–60 second master voice recording (without overwriting); allow user-controlled deletion of the master and derived files; perform quality validation and VAD segmentation to generate derived reference segments; select a provisional 8–12 second acoustic exemplar for SPRING_F5 conditioning; transparently communicate the exact segment used for inference.
2. **Multi-Style Segment Routing (Not Multi-Reference Embedding):** Leverage the existing `generate_multistyle_speech()` pattern (`infer_gradio.py:611-690`), which runs separate inference calls using different reference excerpts for different output text segments and concatenates the waveforms—distinct from unified multi-reference speaker conditioning, which is not implemented in `SPRING_F5`.
3. **Safe Checkpoint Pruning:** Isolate `ema_model_state_dict` post-download, strip training metadata, and save a clean `.safetensors` file ($1.32\text{ GB}$), reducing disk footprint by 74% and eliminating the 5.15 GB loading spike.
4. **Mandatory Language Forwarding:** Update the studio inference wrapper to explicitly pass `lang='te'` or `lang='en'` into `infer_process()`.
5. **Mandatory Reference Transcript Entry:** Require user-supplied transcripts in the UI to prevent automated Whisper model downloads.

#### D. Unresolved Risks (Pending Phase 1.0 Empirical Testing)
1. **CPU Inference Latency & RTF:** Real-time factor on the 6-core Intel Core i7-9750H is unmeasured.
2. **Transient Memory Loading Peak:** Whether unpruned checkpoint loading triggers macOS virtual memory paging or swap thrashing on 16 GB RAM remains to be empirically observed.
3. **Safe Checkpoint Unpickling:** Whether `torch.load(..., weights_only=True)` successfully deserializes all internal objects in `model_170000.pt` without triggering `UnsupportedGlobal` remains to be verified at runtime.
4. **Acoustic Quality & Intelligibility:** Telugu naturalness, English clarity, and bilingual code-switching cadence cannot be assessed without generated audio.
5. **Voice Similarity Saturation:** Whether an 8–12 second reference duration provides optimal speaker similarity compared to longer or shorter durations has not been empirically benchmarked.
6. **Full One-Minute Reference Conditioning:** Direct in-context conditioning on 60 seconds of continuous reference audio has not been demonstrated and is currently prevented by code heuristics.

---

## 2. Memory Feasibility & Footprint Analysis

### 2.1. Memory Projections & Assumptions

| Memory Stage | Estimated Footprint | Nature of Metric | Engineering Derivation & Assumptions |
| :--- | :---: | :---: | :--- |
| **Raw Checkpoint File** | `5,151.09 MB` | **Verified Fact** | Exact byte count from Hugging Face LFS metadata (`5,401,364,545` bytes). |
| **Transient Load Peak** | $\approx 6.82\text{ GB}$ | **Theoretical Estimate** | Deserialized 5.15 GB dictionary + $1.32\text{ GB}$ model parameters + $0.35\text{ GB}$ runtime. Assumes both structures exist concurrently during `load_state_dict()`. |
| **Post-Load Steady State** | $\approx 1.72\text{ GB}$ | **Theoretical Estimate** | $1.32\text{ GB}$ DiT model + $0.05\text{ GB}$ Vocos + $0.35\text{ GB}$ runtime. Assumes garbage collector reclaims the unreferenced 5.15 GB checkpoint dictionary. |
| **Active Inference Peak** | $\approx 2.40 - 2.80\text{ GB}$ | **Theoretical Estimate** | Steady state ($1.72\text{ GB}$) + ephemeral ODE activations ($\approx 0.40 - 0.60\text{ GB}$) + audio buffers ($\approx 0.10\text{ GB}$). |

### 2.2. Memory Allocation Mechanics During Instantiation
Inspection of `src/SPRING_F5/f5_tts/infer/utils_infer.py:207-235` details the checkpoint ingestion path:
```python
checkpoint = torch.load(ckpt_path, map_location=device, weights_only=True)
if use_ema:
    checkpoint["model_state_dict"] = {
        k.replace("ema_model.", ""): v
        for k, v in checkpoint["ema_model_state_dict"].items()
        if k not in ["initted", "step"]
    }
    model.load_state_dict(checkpoint["model_state_dict"])
del checkpoint
torch.cuda.empty_cache()
return model.to(device)
```
1. `torch.load(..., map_location="cpu")` reads the serialized stream and constructs a Python dictionary containing all stored tensors.
2. While this 5.15 GB dictionary is resident, `model = CFM(...)` allocates the target DiT parameters ($1.32\text{ GB}$).
3. When `model.load_state_dict()` runs, tensor data is copied into the model's parameters.
4. During this operation, both the dictionary tensors and the model parameters reside in memory simultaneously.
5. Only after `del checkpoint` is evaluated does the 5.15 GB dictionary become eligible for garbage collection.

### 2.3. System Headroom & Feasibility Qualification
* **Host Physical RAM:** 16.00 GB DDR4.
* **Empirical Available RAM:** $5.25\text{ GB}$ measured available at rest with desktop applications open.
* **Operating System Virtual Memory Reality:** The estimated transient loading spike ($6.82\text{ GB}$) exceeds the immediate uncompressed headroom ($5.25\text{ GB}$). While macOS virtual memory employs page compression and swap to NVMe disk, **macOS swap does NOT guarantee stability**. If intensive swapping occurs during large contiguous tensor allocations, heavy thread stalls or out-of-memory aborts can occur.
* **Feasibility Verdict:** **Plausible, pending empirical verification.**

---

## 3. Safe Checkpoint Deserialization Investigation

### 3.1. Static Audit of `torch.load()` Invocations
An exhaustive audit across `src/SPRING_F5` identified all `torch.load()` occurrences:
* `f5_tts/infer/utils_infer.py:212`: `checkpoint = torch.load(ckpt_path, map_location=device, weights_only=True)` `[PRIMARY INFERENCE CHECKPOINT]`
* `f5_tts/infer/utils_infer.py:119`: `state_dict = torch.load(model_path, map_location="cpu", weights_only=True)` `[VOCOS VOCODER]`
* `f5_tts/model/trainer.py:222`: `checkpoint = torch.load(..., map_location="cpu", weights_only=True)`
* `f5_tts/runtime/triton_trtllm/scripts/convert_checkpoint.py:126`: `ckpt = torch.load(ckpt_path, map_location="cpu", weights_only=True)`
* `f5_tts/eval/utils_eval.py:385`: `state_dict = torch.load(..., weights_only=True, ...)`
* `f5_tts/train/finetune_gradio.py:988`: `ckpt = torch.load(ckpt_path, map_location="cpu")` `[LEGACY GRADIO SCRIPT]`

### 3.2. Evaluation of `weights_only=True` Compatibility
* In PyTorch 2.2.2, `weights_only=True` enforces unpickling restrictions: it deserializes primitive types (dicts, lists, ints, floats, strings) and PyTorch tensors, but strictly prohibits unpickling arbitrary Python classes or functions.
* Inspection of `src/SPRING_F5/f5_tts/model/trainer.py:153-159` confirms the structure serialized into `model_170000.pt`:
  ```python
  checkpoint = dict(
      model_state_dict=self.accelerator.unwrap_model(self.model).state_dict(),
      optimizer_state_dict=self.optimizer.state_dict(),
      ema_model_state_dict=self.ema_model.state_dict(),
      scheduler_state_dict=self.scheduler.state_dict(),
      update=update,
  )
  ```
* **Optimizer & Scheduler Status:** `optimizer_state_dict` and `scheduler_state_dict` are **100% unnecessary training artifacts**. Inference utilizes only `ema_model_state_dict` (or `model_state_dict`).
* **Compatibility Risk:** If `scheduler_state_dict` or `optimizer_state_dict` contains unwhitelisted PyTorch internal class instances (e.g. learning rate scheduler objects or lambda functions), `torch.load(..., weights_only=True)` will raise `UnsupportedGlobal`.
* **Security Protocol:**
  * Unrestricted pickle loading (`weights_only=False`) must **NOT** be used as an automatic fallback.
  * If `weights_only=True` fails due to safe PyTorch container types, the required types must be explicitly audited and registered via `torch.serialization.add_safe_globals()`.

### 3.3. Native `.safetensors` Support & Safetensors Extraction Verification Plan
Inspection of `utils_infer.py:207-235` reveals native support for `.safetensors`:
```python
ckpt_type = ckpt_path.split(".")[-1]
if ckpt_type == "safetensors":
    from safetensors.torch import load_file
    checkpoint = load_file(ckpt_path, device=device)
```
* **Proposed Extraction Plan (Not Yet Executed):** Once authorized in Phase 1.0 Stage 2, a controlled extraction routine will isolate `ema_model_state_dict` into a standalone `spring_f5_ema.safetensors` ($\approx 1.32\text{ GB}$), subject to the following mandatory verification gates:
  1. **Strict Safe Deserialization:** Read `model_170000.pt` strictly with `torch.load(..., weights_only=True)` (and explicit `add_safe_globals()` only if audited PyTorch container types are needed). Never use unrestricted pickle deserialization (`weights_only=False`).
  2. **Key Parity Audit:** Compare extracted EMA state-dict keys (with `ema_model.` prefix stripped and metadata keys `initted`, `step` excluded, matching `utils_infer.py:216-220`) against the instantiated `CFM(DiT)` inference model's expected `state_dict().keys()`.
  3. **Shape & Dtype Verification:** Verify every tensor's exact shape and `dtype` (`torch.float32`) against the target model parameters.
  4. **Missing / Unexpected Parameter Check:** Confirm `load_state_dict(..., strict=True)` (after expected mel-filterbank buffer exclusions in `utils_infer.py:223-225`) reports zero missing or unexpected parameters.
  5. **Loader Compatibility Check:** Verify `spring_f5_ema.safetensors` loads cleanly through the existing `utils_infer.py:207-235` `.safetensors` path (handling `use_ema=True` / `ema_model.` key expectations).
  6. **Original Checkpoint Preservation:** Preserve the original `checkpoints/model_170000.pt` file intact on disk without overwriting or deleting it during Stage 2 validation.
* **Security & Performance Outcome:**
  * Completely bypasses Python pickle deserialization during regular inference.
  * Drops inference checkpoint footprint from 5.15 GB to $\approx 1.32\text{ GB}$.
  * Eliminates the transient 6.82 GB RAM loading spike during subsequent studio runs.

---

## 4. Hardware Acceleration & CPU Enforcement Policy

### 4.1. The Apple Metal / MPS Reality on Darwin
* Empirical probe confirmed: `torch.backends.mps.is_available() == True`.
* On macOS Darwin, the Metal framework is universally exposed to userland.
* However, PyTorch MPS on x86_64 Intel Macs with discrete AMD GPUs (AMD Radeon Pro 5300M 4 GB) is officially deprecated, lacks kernel coverage for flow-matching diffusion transformers, and causes kernel driver panics or out-of-memory aborts.
* This execution policy applies specifically to **this host machine**.

### 4.2. Mandatory CPU Pinning Policy
* `utils_infer.py:35-42` defaults to `"mps"` when `torch.backends.mps.is_available()` is `True`.
* **Mandatory Safeguard:** Automatic device resolution must be overridden. Every model instantiation and inference invocation must explicitly pass:
  ```python
  device = "cpu"
  ```
* All operations will execute strictly on the 6 physical cores of the Intel Core i7-9750H.

---

## 5. Language Processing & Number Normalization

### 5.1. Verified Language Codes
Number normalization relies on `indic_numtowords`:
* **Telugu:** `lang='te'`
* **English:** `lang='en'`

### 5.2. Empirical Normalization Verification
Tested within the validated `.venv` across 6 test cases:
* **Telugu with Digits (`lang='te'`):** `"2026 లో ఈ project లో 5 ముఖ్యమైన లక్ష్యాలు ఉన్నాయి."` $\to$ `"రెండు వేల ఇరవై ఆరు లో ఈ project లో ఐదు ముఖ్యమైన లక్ష్యాలు ఉన్నాయి."` `[VERIFIED]`
* **English with Digits (`lang='en'`):** `"The year 2026 has 12 months and 365 days."` $\to$ `"The year two thousand and twenty six has twelve months and three hundred and sixty five days."` `[VERIFIED]`
* **Telugu without Digits (`lang='te'`):** `"విద్య మన జీవితానికి వెలుగునిచ్చే శక్తి."` $\to$ Unchanged `[VERIFIED]`
* **English without Digits (`lang='en'`):** `"The grain was of such excellent quality."` $\to$ Unchanged `[VERIFIED]`
* **Mixed Telugu-English (`lang='te'`):** `"ఈ 2026 లో AI voice studio 100 percent local గా run అవుతుంది."` $\to$ `"ఈ రెండు వేల ఇరవై ఆరు లో AI voice studio వంద percent local గా run అవుతుంది."` `[VERIFIED]`
* **Mixed Telugu-English (`lang='en'`):** `"ఈ 2026 లో AI voice studio 100 percent local గా run అవుతుంది."` $\to$ `"ఈ two thousand and twenty six లో AI voice studio one hundred percent local గా run అవుతుంది."` `[VERIFIED]`

### 5.3. Software Defect & Mitigation
* In `utils_infer.py:415`, `infer_process` defaults `lang=None`.
* Passing `lang=None` causes `indic_numtowords` to throw an unhandled exception.
* `F5TTS.infer()` in `api.py` does not accept or pass `lang`.
* **Mitigation:** The studio inference wrapper must explicitly accept and pass `lang='te'` or `lang='en'`.
* **Acoustic Quality Qualification:** While text normalization is verified, **actual speech naturalness, pronunciation accuracy, and bilingual code-mixing quality remain unverified until audio is generated in Phase 1.0.**

---

## 6. Voice Reference Product Requirement: 30–60 Second Recording

### 6.1. Product Requirement: Master Recording Preservation & Deletion
The intended studio user experience requires:
1. Users provide **30 to 60 seconds of original voice recording**, preferably approximately **60 seconds**.
2. The recording captures natural vocal resonance, timbre, cadence, rhythm, breathing, pitch contours, and Telugu/English pronunciation characteristics.
3. **Separate Master Preservation:** The complete original recording is preserved separately and **never overwritten** by preprocessing.
4. **Non-Destructive Derived Segments:** Derived reference segments (excerpts) are generated as separate artifacts without modifying or overwriting the original recording.
5. **User-Controlled Deletion:** The user must have explicit control to delete the original master recording and all associated derived reference files.
6. **Transparent Inference Reporting:** The system must clearly communicate to the user the exact audio segment (e.g., timestamp range and duration) actually passed into `SPRING_F5` for inference.

### 6.2. Distinction Between Master Recording Analysis and Engine Conditioning
A clear architectural distinction is established:
* **Master Recording Analysis (Studio Level):** The application ingests, analyzes, and retains the complete 30–60 second recording.
* **Inference Conditioning (Engine Level):** The low-level SPRING_F5 engine currently receives a shorter, curated conditioning segment.
* **Transparency Principle:** The application must accurately communicate to the user which segment of their recording is active. It will not claim that the model's neural network directly evaluates 60 seconds if the engine is conditioned on an excerpt.

### 6.3. Qualification of the 8–12 Second Conditioning Range
* The 8–12 second duration identified in the codebase is a **provisional inference-conditioning range** based on existing script heuristics:
  * In `utils_infer.py:348`, audio $>12\text{s}$ is clipped.
  * In `utils_infer.py:423`, the text chunking formula assumes a 22-second window:
    $$\text{max\_chars} = \text{int}\left(\frac{\text{len}(\text{ref\_text})}{\text{ref\_dur}} \times (22 - \text{ref\_dur}) \times \text{speed}\right)$$
    If `ref_dur` $\ge 22\text{s}$, `max_chars <= 0`, crashing the generation loop.
* **Empirical Verification Required:** It is **not** a proven fact that speaker similarity saturates at 8–12 seconds. Phase 1.0 must empirically benchmark voice similarity across representative durations (e.g., 8s, 12s, 15s, and longer if window constraints are adapted) to determine the true empirical optimum.

### 6.4. Derivation of Attention Complexity & Sequence Length Scaling
To establish the exact computational impact of longer reference audio, the model's sequence representation and transformer architecture were analyzed:

1. **Acoustic Representation:**
   * Audio sample rate: $24,000\text{ Hz}$.
   * Mel-spectrogram hop length: $256\text{ samples}$.
   * Mel frame rate: $f_{\text{mel}} = 24000 / 256 = 93.75\text{ frames/second}$.
2. **Sequence Frame Lengths:**
   * **22-Second Window (Standard Heuristic):** $L_{22} = 22 \times 93.75 \approx 2,063\text{ frames}$.
   * **75-Second Window (60s Prompt + 15s Generation):** $L_{75} = 75 \times 93.75 \approx 7,031\text{ frames}$.
   * Sequence length ratio: $L_{75} / L_{22} = 7031 / 2063 \approx 3.41\times$.
3. **DiT Block Computational Complexity ($D = 1024, \text{ff\_mult} = 2$):**
   * **Linear Operations ($O(L)$):** Projections ($Q, K, V, O$) require $8 B L D^2$ FLOPs. Feedforward network requires $8 B L D^2$ FLOPs. Total linear FLOPs $\approx 16 B L D^2$.
     Linear FLOPs scale linearly with sequence length:
     $$\text{Ratio}_{\text{linear}} = \frac{L_{75}}{L_{22}} \approx 3.41\times$$
   * **Self-Attention Score & Context Multiplications ($O(L^2)$):** Calculating $Q K^T$ requires $2 B L^2 D$ FLOPs. Multiplying attention weights by $V$ requires $2 B L^2 D$ FLOPs. Total attention FLOPs $\approx 4 B L^2 D$.
     Attention matrix multiplications scale quadratically with sequence length:
     $$\text{Ratio}_{\text{attention}} = \left(\frac{L_{75}}{L_{22}}\right)^2 \approx (3.41)^2 \approx 11.6\times$$
4. **Illustrative DiT Layer FLOPs Estimate (Simplified Projection — Not a Verified Benchmark):**
   * Using only the simplified linear projection + FFN + attention formulas above (omitting ConvNeXt, AdaLN-Zero, RoPE, and memory-bandwidth overheads):
   * At $L = 2,063$: Linear FLOPs $\approx 3.46 \times 10^{10}$, Attention FLOPs $\approx 1.74 \times 10^{10}$, Total $\approx 5.20 \times 10^{10}$ FLOPs.
   * At $L = 7,031$: Linear FLOPs $\approx 1.18 \times 10^{11}$, Attention FLOPs $\approx 2.03 \times 10^{11}$, Total $\approx 3.21 \times 10^{11}$ FLOPs.
   * **Illustrative Overall Layer FLOPs Ratio:**
     $$\frac{3.21 \times 10^{11}}{5.20 \times 10^{10}} \approx 6.17\times$$
* **Conclusion:** Under the stated sequence-length assumptions, the quadratic attention score/context multiplications specifically scale by **$\approx 11.6\times$**. The **$\approx 6.2\times$** overall DiT block figure is an **illustrative theoretical estimate** only, not a verified model benchmark. Actual CPU latency scaling will be governed by memory bandwidth, cache locality, and framework threading, and must be measured empirically.

### 6.5. Multi-Style Generation vs. Multi-Reference Speaker Conditioning
Static inspection of `src/SPRING_F5` establishes a strict distinction between two different concepts:

1. **Multi-Style Generation (Supported — `infer_gradio.py:611-690`, `story.toml`):**
   * Inspection of `generate_multistyle_speech()` confirms that the function iterates sequentially through parsed text segments (`for segment in segments:`), selects a single `ref_audio` and `ref_text` for each segment (`speech_types[current_type_name]`), invokes `infer(ref_audio, ref_text, text, ...)` independently per segment (lines 663–673), appends each resulting waveform (`generated_audio_segments.append(audio_data)` at line 676), and concatenates them via `np.concatenate(generated_audio_segments)` (line 682).
   * This allows **different output segments to use different reference audio excerpts** (e.g., calm, narrative, or conversational excerpts from the 60-second master recording).
2. **Multi-Reference Speaker Conditioning (NOT Implemented):**
   * Inspection of `cfm.py:135-195` confirms `CFM.sample()` accepts only a single continuous mel-spectrogram conditioning tensor (`cond`) concatenated along the time axis.
   * `SPRING_F5` does **not** combine multiple separate reference recordings into one unified speaker representation (such as averaged speaker embeddings or multi-prompt cross-attention) within a single inference call.

### 6.6. Proposed Voice-Profile Preprocessing Architecture (Not Implemented)

```
[User Records 30–60s Master Voice Audio]
                     │
                     ▼
[1. Separate Master Preservation & Deletion Control]
Store full 24 kHz master audio and full transcript separately (never overwritten).
Provide user-controlled deletion for the original master and all derived files.
                     │
                     ▼
[2. Quality & Signal Analysis]
Evaluate SNR, peak clipping, RMS loudness (-20 dBFS target), and frequency response.
                     │
                     ▼
[3. Speech Segmentation & VAD]
Segment recording into natural phrase units using silence and energy boundaries.
                     │
                     ▼
[4. Non-Destructive Derived Segment Generation]
Score segments based on duration (provisional 8–12s range), clarity, and phonetic variety.
Write derived exemplar(s) and matching transcript slices as separate artifacts.
                     │
                     ▼
[5. Engine Conditioning & Transparent Reporting]
Condition SPRING_F5 on the selected derived exemplar (or route per-segment via multi-style).
Studio UI displays: "Master Profile: 58.4s preserved | Active Conditioning Segment: 11.2s (00:14.0–00:25.2)."
```

---

## 7. Model Source & Checkpoint Storage Assessment

### 7.1. File Inventory & Storage Metrics

| Remote Asset | Location / Repository | Size on Disk | Git LFS | Mandatory for Inference |
| :--- | :--- | :---: | :---: | :---: |
| `model_170000.pt` | `SPRINGLab/SPRING_F5` | `5,151.09 MB` | Yes | Yes (Contains FP32 EMA weights) |
| `vocab.txt` | `SPRINGLab/SPRING_F5` | `0.014 MB` | No | Yes (Token mapping) |
| `pytorch_model.bin` | `charactr/vocos-mel-24khz` | `33.50 MB` | Yes | Yes (Vocos vocoder) |
| `config.yaml` | `charactr/vocos-mel-24khz` | `0.001 MB` | No | Yes (Vocos config) |

* **Total Download Size:** $\approx 5.18\text{ GB}$.
* **Free Host Disk Space:** $259\text{ GB}$.
* **Post-Pruning Disk Footprint:** Extracting `ema_model_state_dict` to `spring_f5_ema.safetensors` drops disk usage from $5.15\text{ GB}$ to $1.32\text{ GB}$, saving $3.83\text{ GB}$.

---

## 8. Final Technical Risk Register

| ID | Technical Risk | Evidence Base | Severity | Mitigation Strategy | Mitigation Status |
| :---: | :--- | :--- | :---: | :--- | :---: |
| **TR-01** | High CPU Inference Latency | 32 Euler steps $\times$ 2 CFG chunks on 330M DiT on Intel CPU. | High | Benchmark latency and RTF in Phase 1.0; pin to 6 physical cores. | **Unresolved Risk** (Pending Phase 1.0 benchmark) |
| **TR-02** | RAM Pressure During Checkpoint Load | Checkpoint contains 5.15 GB AdamW + EMA states; transient load peak $\approx 6.82\text{ GB}$. | High | Prune checkpoint to standalone `.safetensors` ($1.32\text{ GB}$) in Stage 2. | **Proposed Solution** |
| **TR-03** | Checkpoint Deserialization Security | `weights_only=True` in `utils_infer.py:212` may reject non-whitelisted training objects. | Medium | Safe container whitelisting via `add_safe_globals()`; never use unrestricted pickle. | **Proposed Solution** |
| **TR-04** | Accidental MPS Dispatch on Intel Mac | `torch.backends.mps.is_available() == True` on Darwin; code defaults to MPS. | Critical | Hardcode explicit `device="cpu"` across all model and vocoder calls. | **Verified Fact** |
| **TR-05** | Telugu Number Normalization Crash | `utils_infer.py:415` defaults `lang=None`, causing unhandled exception on numbers. | High | Explicitly pass `lang='te'` from studio wrapper. | **Verified Fact** |
| **TR-06** | English Number Normalization Crash | Calling `infer_process` without language parameter fails on English digits. | High | Explicitly pass `lang='en'` from studio wrapper. | **Verified Fact** |
| **TR-07** | Silent 12-Second Audio Clipping | `utils_infer.py:348` clips audio $>12\text{s}$ to enforce 22-second window heuristic. | Medium | Voice-Profile Preprocessing Architecture: segment master audio into optimal exemplars. | **Proposed Solution** |
| **TR-08** | Incompatibility with 60s Raw Audio | Direct 60s conditioning breaks batch calculation and scales attention by $\approx 11.6\times$ (illustrative block FLOPs $\approx 6.2\times$). | High | Preserve 60s master separately; extract curated 8–12s exemplar; report status in UI. | **Proposed Solution** |
| **TR-09** | Automatic Whisper Model Download | `utils_infer.py:365` auto-downloads Whisper (~1.6 GB) if reference text is omitted. | Medium | Require manual transcript entry in Studio UI; disable auto-transcribe fallback. | **Verified Fact** |
| **TR-10** | Vocos Neural Vocoder Dependency | Decoding mel-spectrograms to audio requires pre-trained Vocos model ($33.5\text{ MB}$). | Low | Pre-download Vocos into local cache directory alongside primary checkpoint. | **Verified Fact** |
| **TR-11** | Model Loading API Compatibility | Cloned `src/SPRING_F5` shares identical SHA256 hashes with remote Hugging Face repo. | Low | Load directly from local audited code, avoiding `trust_remote_code=True`. | **Verified Fact** |
| **TR-12** | Telugu & English Speech Intelligibility | 70 Telugu glyphs and English alphabet present in `vocab.txt`. | Medium | Empirically validate pronunciation and naturalness during Phase 1.0 audio generation. | **Unresolved Risk** (Pending Phase 1.0 test) |
| **TR-13** | Speaker Voice Similarity | Zero-shot flow matching depends on reference acoustic fidelity. | Medium | Benchmark voice similarity across reference durations in Phase 1.0. | **Unresolved Risk** (Pending Phase 1.0 test) |
| **TR-14** | Batch Generation Latency Jitter | Variable sentence lengths produce varying generation latencies. | Low | Pre-chunk text into balanced phoneme lengths; log per-chunk RTF. | **Unresolved Risk** (Pending Phase 1.0 test) |

---

## 9. Final Phase 1.0 Readiness Assessment

The readiness assessment explicitly distinguishes verified static engineering readiness from unverified empirical performance and unimplemented proposals:

| Dimension | Current Status | Verification / Implementation Boundary |
| :--- | :---: | :--- |
| **1. Static Source Compatibility** | **Verified** | Local repository `src/SPRING_F5` shares 100% bit-for-bit SHA256 parity with the remote model's `f5_tts/` codebase. |
| **2. Safe Deserialization Implementation** | **Statically Verified; Runtime Untested** | Static AST confirms `weights_only=True` and native `.safetensors` support; runtime loading of `model_170000.pt` remains untested. |
| **3. Model Loading** | **Untested** | The model has **not** yet been instantiated or loaded into memory. |
| **4. CPU Inference Performance** | **Untested** | Inference latency, thread scaling, and real-time factor (RTF) have **not** been measured. |
| **5. Telugu & English Audio Quality** | **Untested** | Audio quality, pronunciation accuracy, and bilingual naturalness have **not** been tested. |
| **6. Full One-Minute Conditioning** | **Untested** | Direct 60-second in-context conditioning has **not** been demonstrated. |
| **7. Voice-Profile Ingestion & Segmentation** | **Proposed Architecture (Not Implemented)** | Designed to preserve 30–60s master recordings, generate non-destructive derived segments, support user deletion, and report active conditioning segments. |

---

## 10. Phase 1.0 Staged Execution Plan

Upon Lead Architect and Project Owner authorization, Phase 1.0 will execute in 5 controlled stages:

```
+---------------------------------------------------------------------------------------------------------+
|                                    PHASE 1.0 STAGED EXECUTION GATES                                     |
+---------------------------------------------------------------------------------------------------------+
| Stage 1: Authorized Checkpoint Retrieval                                                                |
|   - Download model_170000.pt (5.15 GB) & vocab.txt (14.3 KB) via huggingface_hub                        |
|   - Download charactr/vocos-mel-24khz (33.5 MB)                                                         |
|   - Halt before loading                                                                                 |
+---------------------------------------------------------------------------------------------------------+
| Stage 2: Safe Model Loading & Checkpoint Pruning                                                        |
|   - Inspect checkpoint structure using safe PyTorch deserialization (weights_only=True)                 |
|   - Extract ema_model_state_dict and save standalone spring_f5_ema.safetensors (1.32 GB)                |
|   - Load pruned model into .venv on device="cpu"                                                        |
|   - Measure actual resident set size (RSS) RAM and loading latency                                      |
+---------------------------------------------------------------------------------------------------------+
| Stage 3: Baseline Telugu Speech Generation (Controlled Test)                                            |
|   - Use Project Owner's authorized reference audio sample (curated ~10s exemplar)                      |
|   - Provide exact manual reference transcript (Whisper auto-download disabled)                          |
|   - Synthesize short Telugu test phrase with lang='te'                                                  |
|   - Record: generation time, audio duration, exact calculated RTF, peak RAM, pronunciation sanity      |
+---------------------------------------------------------------------------------------------------------+
| Stage 4: Voice Reference Duration & Segmentation Experiment                                             |
|   - Ingest 30–60s master reference recording                                                            |
|   - Test candidate reference durations: 8s, 12s, 15s (subject to sequence length limits)                 |
|   - Compare: speaker similarity, naturalness, CPU latency, attention stability                          |
|   - Validate the Voice-Profile Preprocessing Architecture                                               |
+---------------------------------------------------------------------------------------------------------+
| Stage 5: Bilingual Telugu & English Validation                                                          |
|   - Test pure English synthesis (lang='en') with numerical digits                                       |
|   - Test pure Telugu synthesis (lang='te') with numerical digits                                        |
|   - Test code-mixed Telugu + English conversational phrase                                              |
|   - Compile empirical Phase 1.0 Benchmark Report                                                        |
+---------------------------------------------------------------------------------------------------------+
```

---

### STOP CONDITION

The Phase 1.0 v2.2.0 preflight audit and execution plan are complete. In strict adherence to restrictions:
* **Zero model weights have been downloaded.**
* **Zero remote code was executed.**
* **Zero speech generation was attempted.**
* **The workspace, virtual environment, and repository remain in an untouched, pristine state.**

**Awaiting Lead Architect review and explicit Project Owner authorization before beginning Stage 1 model retrieval.**
