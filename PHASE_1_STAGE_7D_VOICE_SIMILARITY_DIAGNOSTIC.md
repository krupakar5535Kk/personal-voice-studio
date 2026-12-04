# Personal Voice Studio — Phase 1.0 Stage 7D Voice Similarity Diagnostic Audit
**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Project Owner:** Krupakar  
**Lead Architect:** ChatGPT  
**Implementation Engineer:** Gemini Hydrogen Medium via Antigravity  
**Date:** November 28, 2026  
**Workspace:** `<REPO_ROOT>`  
**Status:** **DIAGNOSTIC AUDIT COMPLETE — STOPPED FOR LEAD ARCHITECT REVIEW**

---

## 1. Executive Diagnosis

Stage 7C generated clean, intelligible 24 kHz English (`stage7c_personal_en.wav`) and Telugu (`stage7c_personal_te.wav`) speech with zero implementation-level wiring errors: the intended reference WAVs, verified transcripts, language codes (`en`, `te`), and 24 kHz mono waveforms were all passed into `CFM(DiT)` and `Vocos` without OOV tokens (`0` OOV), cache collisions, or unexpected 12-second cropping.

However, objective acoustic comparison and code-level inspection identify **why the generated voice diverges from the Project Owner's natural voice**:
1. **Model Conditioning Limitation (Primary):** `SPRING_F5` (`CFM(DiT)`) uses **zero-shot in-context mel-spectrogram continuation** with **no dedicated speaker encoder** (no ECAPA-TDNN or speaker embedding). Under default `cfg_strength=2.0`, generation drifts toward the `IndicVoices`/`Rasa` studio training prior—evidenced by a measured **`+386 Hz` (English)** and **`+350 Hz` (Telugu)** upward shift in spectral centroid (`2,195 -> 2,581 Hz` and `1,949 -> 2,299 Hz`).
2. **Reference Excerpt & Channel Factors (Primary Co-Factor):**
   * The English excerpt (`english_ref_clean_09s.wav`, `0.34s–9.35s`) was spoken in an animated storytelling register (`F0_med = 202.7 Hz`, `IQR = 88.8 Hz`) rather than the speaker's calmer baseline across the 60s recordings (`196.3 Hz` EN master / `187.5 Hz` TE master).
   * The Telugu excerpt (`telugu_ref_12s.wav`) contains **`37.0%` silence** and low RMS (`-24.28 dBFS`), triggering a `1.637x` internal RMS boost before mel extraction and inflating the heuristic duration ratio.
   * Both source files are WhatsApp `128 kbps` AAC-LC recordings, introducing consumer-mic/codec mismatch against studio training priors.
3. **CPU Execution:** CPU `float32` inference is **not** a cause of reduced speaker similarity.

---

## 2. Actual Inference Call Flow (Verified from Source)

Traced from `stage7c_run.py` into `src/SPRING_F5`:

1. **Entry (`stage7c_run.py`):** Calls `utils_infer.preprocess_ref_audio_text(ref_audio, ref_text)` and `utils_infer.infer_process(..., ema_model, vocoder, mel_spec_type="vocos", nfe_step=32, cfg_strength=2.0, sway_sampling_coef=-1.0, speed=1.0, device="cpu", lang=...)`.
2. **Reference Preprocessing (`utils_infer.py:304-387`):**
   * Computes MD5 hash of the WAV file (`_ref_audio_cache`; distinct hashes for EN and TE, no collision).
   * Runs `silence.split_on_silence` (only clips if `> 12,000 ms`), strips leading/trailing silence (`remove_silence_edges`), and appends `50 ms` trailing silence.
   * Appends `". "` to `ref_text` if missing (`utils_infer.py:378-383`).
3. **Text Normalization & Chunking (`utils_infer.py:415-457`):**
   * Calls `num2vec(gen_text, lang=lang)` (`lang='en'` or `'te'`).
   * Chunks text into `1` batch (`len(gen_text_batches) == 1` for both Stage 7C runs).
4. **Batch Conditioning & Sampling (`utils_infer.py:461-545`):**
   * Loads `ref_audio` via `torchaudio.load`; checks `if rms < target_rms (0.1): audio = audio * target_rms / rms`.
   * Concatenates `[ref_text + gen_text]` and tokenizes via `convert_char_to_pinyin()` (`utils.py:148-188`).
   * Computes `ref_audio_len = audio.shape[-1] // 256` and heuristic `duration = ref_audio_len + int(ref_audio_len / len(ref_text) * len(gen_text) / speed)`.
   * Calls `model_obj.sample(cond=audio, text=final_text_list, duration=duration, steps=32, cfg_strength=2.0, sway_sampling_coef=-1.0)`.
5. **Mel-to-Audio Decoding (`utils_infer.py:527-538`):**
   * Slices `generated[:, ref_audio_len:, :]`, permutes to `(B, 100, L_gen)`, decodes via `vocoder.decode(generated)` (`Vocos` 24 kHz), and rescales RMS if `rms < 0.1`.

---

## 3. Reference Audio & Transcript Audit (Measured)

* **Tokenization Check (`utils.py:convert_char_to_pinyin` + `vocab.txt`):**
  * **English:** `171` total characters (`ref_text + gen_text`), **`0` OOV characters**.
  * **Telugu:** `216` total characters (`ref_text + gen_text`), **`0` OOV characters**.
* **Preprocessing Duration Check (`preprocess_ref_audio_text`):**
  * **English (`english_ref_clean_09s.wav`):** `9.045s -> 8.935s` (`-0.110s` edge-silence trim only; **no 12s clipping**).
  * **Telugu (`telugu_ref_12s.wav`):** `11.776s -> 11.646s` (`-0.130s` edge-silence trim only; **no 12s clipping**).
* **Master vs. Excerpt Acoustic Baseline:**
  * `english_master_24k.wav` (`61.461s`): `F0_med = 196.3 Hz` (`IQR = 56.8 Hz`), `spec_cent = 2,145 Hz`.
  * `english_ref_clean_09s.wav` (`9.045s`): `F0_med = 202.7 Hz` (`IQR = 88.8 Hz`), `spec_cent = 2,195 Hz`, `rms = -16.77 dBFS`, `22.8%` silence. *(Animated storytelling opening; widest pitch swing in the recording).*
  * `telugu_master_24k.wav` (`60.587s`): `F0_med = 187.5 Hz` (`IQR = 61.0 Hz`), `spec_cent = 1,999 Hz`.
  * `telugu_ref_12s.wav` (`11.776s`): `F0_med = 198.1 Hz` (`IQR = 47.6 Hz`), `spec_cent = 1,949 Hz`, `rms = -24.28 dBFS`, **`37.0%` silence**. *(Low RMS triggered `1.637x` scaling; high pause ratio).*
* **Transcript Alignment:** Verified word-for-word against audio in Stage 7B/7C (`0` missing or invented words).

---

## 4. Speaker-Conditioning Implementation Findings

Inspected `src/SPRING_F5/f5_tts/model/cfm.py:85-195` and `dit.py`:
* **Mechanism:** `CFM.sample()` converts raw waveform `cond` to a 100-bin mel spectrogram (`self.mel_spec(cond)`), masks frames `[0 : cond_seq_len]` (`step_cond`), and integrates the remaining frames from noise.
* **No Dedicated Speaker Encoder:** There is no speaker-verification embedding (ECAPA-TDNN / x-vector) or explicit speaker-similarity loss. Speaker identity is inferred solely from local in-context continuation of `step_cond` inside `DiT` self-attention.
* **Classifier-Free Guidance (`cfg_strength=2.0`):** At each Euler step, `pred_cfg = pred + (pred - null_pred) * 2.0` amplifies text-conditioned alignment, which can pull spectral timbre toward the fine-tuned multi-speaker prior (`IndicVoices`/`Rasa`) when the reference recording differs in microphone/codec characteristics (`128 kbps` AAC) or prosody.

---

## 5. Generated Audio Analysis (Measured vs. Reference)

| Metric | `english_ref_clean_09s.wav` | `stage7c_personal_en.wav` | `telugu_ref_12s.wav` | `stage7c_personal_te.wav` |
| :--- | :---: | :---: | :---: | :---: |
| **Duration** | `9.045s` | `7.744s` | `11.776s` | `7.627s` |
| **RMS (dBFS)** | `0.14496` (`-16.77`) | `0.12998` (`-17.72`) | `0.06110` (`-24.28`) | `0.06999` (`-23.10`) |
| **Peak / Clipped (`\|s\|>=0.999`)** | `0.99591` / `0` | **`1.00000` / `22`** | `0.51135` / `0` | `0.58990` / `0` |
| **Silence (`< -40 dBFS`)** | `22.8%` | `31.8%` | `37.0%` | `30.9%` |
| **Median F0 (Voiced)** | `202.7 Hz` | `210.4 Hz` | `198.1 Hz` | `196.8 Hz` |
| **F0 IQR (Pitch Spread)** | `88.8 Hz` | `52.1 Hz` | `47.6 Hz` | `36.3 Hz` |
| **Spectral Centroid** | `2,195 Hz` | **`2,581 Hz` (`+386 Hz`)** | `1,949 Hz` | **`2,299 Hz` (`+350 Hz`)** |

* **Measurable Findings:**
  * Both generated files show a consistent **`+350–386 Hz` upward shift in spectral centroid** (brighter/thinner vocal tract resonance than the reference) and **narrower pitch IQR** (`52.1 Hz` vs `88.8 Hz` EN; `36.3 Hz` vs `47.6 Hz` TE).
  * `stage7c_personal_en.wav` exhibits **`22` clipped samples** (`peak=1.00000`), whereas `stage7c_personal_te.wav` has `0` clipped samples.
  * Intelligibility and sentence completeness were confirmed in Stage 7C; perceived speaker similarity is a subjective judgment confirmed by the Project Owner as insufficient.

---

## 6. Confirmed Issues vs. Suspected Issues

* **Confirmed Issues (Code & Measurements):**
  1. `SPRING_F5` has no speaker-identity encoder; zero-shot conditioning is pure mel-prefix continuation.
  2. Spectral centroid shifted `+386 Hz` (EN) and `+350 Hz` (TE) relative to the Project Owner's recordings.
  3. `stage7c_personal_en.wav` has `22` clipped samples (`peak=1.00000`).
  4. `english_ref_clean_09s.wav` has high storytelling pitch variance (`IQR=88.8 Hz`), and `telugu_ref_12s.wav` has `37.0%` silence + low RMS (`-24.28 dBFS`).
  5. Original recordings are `128 kbps` AAC-LC (`mp4a`) WhatsApp audio.
* **Suspected Issues (Hypotheses Requiring Stage 7E Validation):**
  1. `cfg_strength=2.0` may be over-driving the `IndicVoices`/`Rasa` dataset timbre prior over the prompt's vocal timbre.
  2. Selecting a calmer, denser (`<20%` silence), mid-recording excerpt from the 60s masters may improve timbre lock.

---

## 7. Ranked Root Causes

1. **Model Limitations (Rank 1 — Primary):** Zero-shot in-context flow matching without an explicit speaker embedding struggles to preserve fine personal timbre across channel/codec differences (`128 kbps` AAC vs. studio training data), producing the measured `+350–386 Hz` spectral centroid shift.
2. **Probable Reference-Data Issues (Rank 2 — Co-Factor):** Animated storytelling prosody in `english_ref_clean_09s.wav` (`IQR=88.8 Hz`), `37.0%` silence + low RMS in `telugu_ref_12s.wav`, and WhatsApp AAC compression degrade prompt conditioning density.
3. **Inference Configuration Issues (Rank 3 — Tunable):** Default `cfg_strength=2.0` and un-limited output peak (`22` clipped samples in EN).
4. **Confirmed Implementation Errors (Rank 4 — None):** Zero wiring, tokenization, caching, language-code, or cropping bugs found in Stage 7C execution.
5. **Hardware / CPU Limitations (Rank 5 — Not a Cause):** CPU `float32` arithmetic does not alter speaker similarity.

---

## 8. Recommended Corrective Actions (For Future Authorization)

1. **Test Lower `cfg_strength` (`1.2–1.5`) & Cleaner Excerpt Selection (Stage 7E):** Evaluate whether reducing classifier-free guidance and selecting a dense, natural-cadence excerpt from the 60s masters reduces the `+350–386 Hz` spectral shift.
2. **Apply Peak Headroom Limiting (`0.95` peak) on Output WAVs:** Prevent `peak=1.00000` sample clipping.
3. **Evaluate Direct Mic WAV Capture (Bypassing WhatsApp AAC):** If Stage 7E tuning remains insufficient, test an uncompressed `24 kHz+` WAV recording and/or evaluate **LoRA / lightweight fine-tuning** on the Project Owner's 60s recordings (`src/SPRING_F5/f5_tts/train/finetune_cli.py`).

---

## 9. Proposed Minimal Stage 7E Validation Experiment

Without downloading any models or modifying `src/SPRING_F5`:
1. Extract one denser, natural-cadence 9–11s excerpt (`<20%` silence) from `english_master_24k.wav` and `telugu_master_24k.wav` (with exact verified transcripts).
2. Generate `stage7e_en_cfg13.wav` and `stage7e_te_cfg13.wav` at `cfg_strength=1.3` (holding `nfe_step=32`, `device="cpu"`).
3. Compare spectral centroid, F0 IQR, clipping, and Project Owner listening similarity against Stage 7C (`cfg_strength=2.0`).

---

## 10. Files Inspected & Integrity Confirmation

* **Files Inspected:** `src/SPRING_F5/f5_tts/infer/utils_infer.py`, `f5_tts/model/cfm.py`, `f5_tts/model/utils.py`, `inputs/reference/english_original.mp4`, `inputs/reference/telugu_original.mp4`, `inputs/reference/working/*`, `inputs/reference/excerpts/english_ref_clean_09s.wav`, `inputs/reference/excerpts/telugu_ref_12s.wav`, `outputs/stage7c/stage7c_personal_en.wav`, `outputs/stage7c/stage7c_personal_te.wav`, `PHASE_1_STAGE_7C_PERSONAL_VOICE_REPORT.md`.
* **Integrity Confirmed:** Zero source files modified (`git -C src/SPRING_F5 status -s` shows only `?? checkpoints/`), zero packages changed, zero models downloaded, and zero new inference experiments run.

---

## STOP CONDITION

Stage 7D diagnostic audit is complete. **Stopped prior to any corrective experiments or code modifications.**  
Awaiting Lead Architect review.
