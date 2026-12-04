# Expressive Telugu R&D — Stage A: Technical Audit of `SPRING_F5`

**Scope:** Read-only inspection of `backend/app/services/voice_engine.py`, `src/SPRING_F5/f5_tts/api.py`, `src/SPRING_F5/f5_tts/infer/utils_infer.py`, `src/SPRING_F5/f5_tts/model/utils.py`, and `src/SPRING_F5/checkpoints/vocab.txt`.

---

## 1. Architecture & Conditioning Mechanism

`SPRING_F5` is a Flow-Matching Diffusion Transformer (`CFM` + `DiT`: `dim=1024, depth=22, heads=16, ff_mult=2, text_dim=512, conv_layers=4`) paired with a `Vocos` mel-to-wave vocoder (`24 kHz`, `100` mel channels, `hop_length=256`).

1. **Reference Audio Conditioning (`utils_infer.py:303–383`):**
   - `preprocess_ref_audio_text()` splits on silence and **clips reference audio to 6–12 seconds** (`if len(aseg) > 12000: aseg = aseg[:12000]`), trims leading/trailing silence (`-42 dB`), appends `50 ms` trailing silence, and forces `ref_text` to end with `". "`.
   - During `model_obj.sample(cond=audio, text=final_text_list, ...)`, speaker timbre, room acoustics, speaking rate, and **baseline prosody** are inferred in-context by prompting the DiT with `ref_audio` + `ref_text` concatenated with `gen_text`.
2. **Telugu Text Processing & Tokenizer (`utils.py:112–185`, `vocab.txt`):**
   - `vocab.txt` contains **3,413 tokens** (`" "` at index `0` as the unknown/fallback token).
   - `convert_char_to_pinyin()` runs `rjieba.cut()` and `custom_trans` (`; -> ,`, smart quotes -> ASCII). Telugu Unicode characters pass through cleanly as individual codepoints (`OOV: []` for standard Telugu + `.`, `?`, `!`, `,`).
   - Unsupported punctuation (`—`, `–`, `…`, `।`) is not in `vocab.txt` and silently maps to index `0` (space), breaking phrase phrasing.
3. **Duration & Speaking-Rate Estimation (`utils_infer.py:421, 500–515`):**
   - `max_chars` is computed from `len(ref_text) / ref_dur_s * (22 - ref_dur_s) * speed`.
   - Total mel frame count is computed as:
     `duration = ref_audio_len + int(ref_audio_len / ref_text_len * gen_text_len / local_speed)`
   - **Short-text bug (`utils_infer.py:501–502`):** If `len(gen_text) < 10`, `local_speed` drops abruptly to `0.3` (3.3x slower).
   - **Cross-lingual rate distortion:** Using an English reference (`14.1 chars/sec`) to generate Telugu script causes mismatched character-to-syllable duration ratios and imports English declarative cadence onto Telugu utterances.
4. **Pitch, Prosody & Multi-Chunk Continuity:**
   - `SPRING_F5` has **no explicit F0, energy, emotion, or SSML conditioning**. Punctuation (`,`, `?`, `!`, `.`) is the only structural cue inside `vocab.txt`.
   - `infer_batch_process()` synthesizes each batch independently from `(ref_audio, ref_text)` and concatenates with `0.15s` cross-fade. There is **no** acoustic history carried across chunks.

---

## 2. What Can Be Improved Without Retraining vs. What Requires Model Changes

| Improvement | Feasible Without Retraining? | Mechanism |
| :--- | :---: | :--- |
| Same-language Telugu reference conditioning (same speaker) | **Yes** | Replace cross-lingual English reference with speaker's own Telugu conversational reference (`rec_937780861116485a_telugu_ref_7e.wav`). |
| Conversational turn splitting & pause planning | **Yes** | Separate questions and replies with natural turn pauses (`~320ms`) and slight `speed` variation (`1.03` vs `0.97`), avoiding `<10`-char `local_speed=0.3`. |
| Telugu punctuation normalization | **Yes** | Normalize `—`, `…`, `।` to supported `,` / `.` tokens so `vocab.txt` doesn't collapse them to space `0`. |
| Supported inference tuning (`cfg_strength`, `speed`, `sway_sampling_coef`) | **Yes (limited)** | Modest clarity/cadence adjustment without altering frozen production defaults. |
| Explicit word-level stress, rising question F0 contours, or emotion tags | **No** | Requires a prosody-conditioned or speech-LLM architecture (not supported by `SPRING_F5`). |
