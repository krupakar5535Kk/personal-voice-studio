# Personal Voice Studio — Phase 1.0 Stage 7F Final Voice Engine Freeze Report
**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Project Owner:** Krupakar  
**Lead Architect / Technical Reviewer:** ChatGPT  
**Implementation Engineer:** Google Antigravity  
**Date:** November 28, 2026  
**Workspace:** `<REPO_ROOT>`  
**Final Status:** **PASS — STAGE 7F CONFIGURATION FROZEN & VERIFIED (STOPPED BEFORE STAGE 8)**

---

## 1. Final English Configuration (Frozen)

* **Model / Vocoder:** `SPRINGLab/SPRING_F5` (`model_170000_ema.safetensors`) + `charactr/vocos-mel-24khz` (`is_local=True`)
* **Execution Device:** `cpu` (`device="cpu"`)
* **Inference Parameters:** `cfg_strength=2.0`, `nfe_step=32`, `sway_sampling_coef=-1.0`, `speed=1.0`, `ode_method="euler"`, `use_ema=True`, `lang="en"`, `sample_rate=24000`
* **Reference Audio:** `inputs/reference/stage7e/english_ref_7e.wav` (`10.155s`, SHA256 `61937633a84b8ed1f39504d91ec6e3e58b4bf41e1f1193c27fcaf1a335c5790c`)
* **Reference Transcript:** `"The season changed, and winter arrived. Andy had plenty of food and warm home, but poor Greg was shivering and starving, cold with nothing to eat."`

---

## 2. Final Telugu Configuration (Frozen)

* **Model / Vocoder:** `SPRINGLab/SPRING_F5` (`model_170000_ema.safetensors`) + `charactr/vocos-mel-24khz` (`is_local=True`)
* **Execution Device:** `cpu` (`device="cpu"`)
* **Inference Parameters:** `cfg_strength=2.0`, `nfe_step=32`, `sway_sampling_coef=-1.0`, `speed=1.0`, `ode_method="euler"`, `use_ema=True`, `lang="te"`, `sample_rate=24000`
* **Reference Audio:** `inputs/reference/stage7e/telugu_ref_7e.wav` (`9.301s`, SHA256 `9dbc2e5cf79a9c578d73ea90d4aa09b5a8fc9cdda6575171c2fbed7352e7e3b0`)
* **Reference Transcript:** `"మళ్లీ అక్కడి నుండి చూస్తే దూరం నుంచి ఓ నీళ్లు ఉన్నట్టు కనిపిస్తుంది. మళ్లీ దగ్గరికి వెళ్తే అక్కడ వాటర్ లేవు."`

---

## 3. Evidence Supporting Artifact & Configuration Selection

* **Project Owner Listening Decision:** The Project Owner explicitly rejected Telugu `cfg_strength=1.3` (`stage7e_te_cfg13.wav`) because it sounded completely different from the intended voice, and selected the Stage 7E `cfg_strength=2.0` outputs (`stage7e_en_cfg20.wav` and `stage7e_te_cfg20.wav`) as the provisional final candidates.
* **Supporting Technical Properties (Stage 7E):** Both `CFG=2.0` outputs produced clean `24,000 Hz` mono `PCM_16` WAVs with `0` clipped samples (`0.53928` peak EN, `0.70776` peak TE) and used calmer, complete-sentence references compared to Stage 7C. *(Objective acoustic metrics do not prove subjective speaker identity; selection is grounded in the Project Owner's listening decision).*

---

## 4. Configuration-Loading Verification Results (No Speech Generation)

Verified via `.venv/bin/python` (`task-1111`) using `utils_infer.load_model`, `utils_infer.load_vocoder`, `preprocess_ref_audio_text`, `num2vec`, and `convert_char_to_pinyin` **without calling `CFM.sample()` or `infer_process()`**:
* **`CFM(DiT)` + `Vocos` CPU Load:** **PASS** (`device="cpu"`, `use_ema=True`, `is_local=True`)
* **English Config Check (`lang='en'`):** `ref_proc_dur=10.055s | sr=24000 | chars=147 | oov=0 | device=cpu` — **PASS**
* **Telugu Config Check (`lang='te'`):** `ref_proc_dur=9.181s | sr=24000 | chars=109 | oov=0 | device=cpu` — **PASS**

---

## 5. Checkpoint & Reference-File Integrity Checks (SHA256)

All 11 frozen artifacts were verified in `task-1111`:
* `src/SPRING_F5/checkpoints/model_170000.pt`: `5,401,308,398` B | `6824673c8b5e570b2f5ef231e19be2f9e756cfccddee63650ed96f77510092ba` (**Match: `True`**)
* `src/SPRING_F5/checkpoints/model_170000_ema.safetensors`: `1,350,209,776` B | `f73b3778781f61157063d9fa9a887e9547c0ebff5ccd474c1e7b08d8880ec695` (**Match: `True`**)
* `src/SPRING_F5/checkpoints/vocab.txt`: `14,649` B | `880361520170a77a0936f7e3fd81a38dc1a6faf139d6daede781d67d63cc5a0d` (**Match: `True`**)
* `src/SPRING_F5/checkpoints/vocos-mel-24khz/pytorch_model.bin`: `54,365,991` B | `97ec976ad1fd67a33ab2682d29c0ac7df85234fae875aefcc5fb215681a91b2a` (**Match: `True`**)
* `src/SPRING_F5/checkpoints/vocos-mel-24khz/config.yaml`: `461` B | `da9033922f969a47f0c160010226919e59f27761fd5066f3828d46de6650b0fc` (**Match: `True`**)
* `inputs/reference/english_original.mp4`: `998,942` B | `d445331fb15c47d1a3b55baeeb5e0c4fcd9613847ec8396854c10c747640e66f` (**Match: `True`**)
* `inputs/reference/telugu_original.mp4`: `984,735` B | `19b314a4cebaf4d89afcfedcfc36fb73e61d2f09dd6a23ab4fc0d0a2a4e15857` (**Match: `True`**)
* `inputs/reference/stage7e/english_ref_7e.wav`: `487,502` B | `61937633a84b8ed1f39504d91ec6e3e58b4bf41e1f1193c27fcaf1a335c5790c`
* `inputs/reference/stage7e/telugu_ref_7e.wav`: `446,542` B | `9dbc2e5cf79a9c578d73ea90d4aa09b5a8fc9cdda6575171c2fbed7352e7e3b0`
* `outputs/stage7e/stage7e_en_cfg20.wav`: `260,140` B | `ac035c84470d012ed96aae978d080c36d7e5a8b3cd54484ac845861b6cc8ca96`
* `outputs/stage7e/stage7e_te_cfg20.wav`: `343,596` B | `388f61b7d7679f9e2673762e3d6fafb202b7674f35b34bfd695372020af38b1c`

---

## 6. Files Created / Environment Confirmation

* **Files Created:** `VOICE_ENGINE_FINAL_CONFIGURATION.md` and `PHASE_1_STAGE_7F_FINAL_VOICE_ENGINE_FREEZE_REPORT.md`.
* **No Speech Generation / No Experiments:** Zero new WAV files generated; zero additional CFG experiments or model downloads performed.
* **Environment & Source Unchanged:** `.venv` remains at `89` `pip freeze` entries, `requirements.txt` unchanged, `/usr/bin/python3` remains `3.9.6`, and `git -C src/SPRING_F5 status -s` shows only `?? checkpoints/`.

---

## 7. Outstanding Limitations & Final Status

* **Limitations:** CPU-only RTF is `~54–69x` at `nfe_step=32`; runtime requires in-memory shims (`f5_tts.model.trainer`, `matplotlib`, `torch.xpu`) and `transcribe` disabling until Stage 8 wrapper integration.
* **Final Stage 7F Status:** **PASS** — Both language configurations are documented, verified, and frozen without disturbing the working environment.

---

## STOP CONDITION

Stage 7F is complete. **Stopped prior to Stage 8 / backend development.** Awaiting Lead Architect review and authorization for Stage 8.
