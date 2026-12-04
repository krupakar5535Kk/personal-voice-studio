#!/usr/bin/env python3
"""
Isolated Stage C/D controlled experiment comparing:
1. Production SPRING_F5 baseline (English ref + Stage 7F settings + single raw block)
2. Experimental SPRING_F5 expressive Telugu pipeline (Krupakar Telugu ref + conversational turn planner)

Does NOT modify production code, checkpoints, or Supabase DB.
"""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import numpy as np
import soundfile as sf

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT))
sys.path.insert(0, str(REPO_ROOT / "experiments" / "expressive_telugu"))

from analyze_audio import analyze_file  # noqa: E402
from backend.app.config import AppSettings  # noqa: E402
from backend.app.services.voice_engine import VoiceEngineService  # noqa: E402
from text_and_prosody import load_vocab_set, plan_conversational_prosody  # noqa: E402

TEST_SCRIPT = "నువ్వు ఎక్కడికి పోతున్నావు?\n\nనేను ఇక్కడికి వెళ్లి వస్తా."

ENGLISH_REF_WAV = (
    REPO_ROOT
    / "data/voice_profiles/vp_7b986bdd8d5840f7/originals/rec_7f454589336e453e_english_ref_7e.wav"
)
ENGLISH_REF_TEXT = (
    "The season changed, and winter arrived. Andy had plenty of food and warm home, "
    "but poor Greg was shivering and starving, cold with nothing to eat."
)

TELUGU_REF_WAV = (
    REPO_ROOT
    / "data/voice_profiles/vp_7b986bdd8d5840f7/originals/rec_937780861116485a_telugu_ref_7e.wav"
)
TELUGU_REF_TEXT = (
    "మళ్లీ అక్కడి నుండి చూస్తే దూరం నుంచి ఓ నీళ్లు ఉన్నట్టు కనిపిస్తుంది. "
    "మళ్లీ దగ్గరికి వెళ్తే అక్కడ వాటర్ లేవు."
)

OUT_DIR = REPO_ROOT / "experiments" / "expressive_telugu" / "outputs"


def _apply_edge_fade(wav: np.ndarray, sr: int = 24000, fade_ms: int = 12) -> np.ndarray:
    n = int(sr * fade_ms / 1000)
    if len(wav) <= 2 * n or n <= 0:
        return wav
    out = wav.copy()
    ramp = np.linspace(0.0, 1.0, n, dtype=out.dtype)
    out[:n] *= ramp
    out[-n:] *= ramp[::-1]
    return out


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    settings = AppSettings()
    engine = VoiceEngineService(settings)
    engine.initialize()
    if not engine.ready or engine._utils_infer is None:
        print(f"ERROR: Could not initialize engine: {engine.status} {engine.error_message}", file=sys.stderr)
        return 2

    try:
        utils_infer = engine._utils_infer
        vocab = load_vocab_set(settings.vocab_path)

        # 1. Baseline: exact production Stage 7F call with active english_ref_7e.wav
        baseline_wav_path = OUT_DIR / "baseline_spring_f5.wav"
        t0 = time.perf_counter()
        ref_a_en, ref_t_en = utils_infer.preprocess_ref_audio_text(
            str(ENGLISH_REF_WAV), ENGLISH_REF_TEXT
        )
        wav_base, sr, _ = utils_infer.infer_process(
            ref_a_en,
            ref_t_en,
            TEST_SCRIPT,
            engine._ema_model,
            engine._vocoder,
            mel_spec_type=engine.config.mel_spec_type,
            nfe_step=engine.config.nfe_step,
            cfg_strength=engine.config.cfg_strength,
            sway_sampling_coef=engine.config.sway_sampling_coef,
            speed=engine.config.speed,
            target_rms=0.1,
            cross_fade_duration=0.15,
            device=engine.config.device,
            lang="te",
        )
        wav_base = np.asarray(wav_base, dtype=np.float32)
        sf.write(str(baseline_wav_path), wav_base, sr, subtype="PCM_16")
        base_gen_s = round(time.perf_counter() - t0, 2)

        # 2. Experimental: Telugu ref (same speaker Krupakar) + conversational turn planner
        exp_wav_path = OUT_DIR / "experimental_spring_f5.wav"
        turns = plan_conversational_prosody(TEST_SCRIPT, vocab=vocab)
        t1 = time.perf_counter()
        ref_a_te, ref_t_te = utils_infer.preprocess_ref_audio_text(
            str(TELUGU_REF_WAV), TELUGU_REF_TEXT
        )
        pieces: list[np.ndarray] = []
        for turn in turns:
            wav_t, sr_t, _ = utils_infer.infer_process(
                ref_a_te,
                ref_t_te,
                turn.text,
                engine._ema_model,
                engine._vocoder,
                mel_spec_type=engine.config.mel_spec_type,
                nfe_step=32,
                cfg_strength=turn.cfg_strength,
                sway_sampling_coef=-1.0,
                speed=turn.speed,
                target_rms=0.1,
                cross_fade_duration=0.15,
                device="cpu",
                lang="te",
            )
            arr = _apply_edge_fade(np.asarray(wav_t, dtype=np.float32), sr=sr_t, fade_ms=12)
            pieces.append(arr)
            if turn.pause_after_ms > 0:
                pieces.append(np.zeros(int(sr_t * turn.pause_after_ms / 1000), dtype=np.float32))

        wav_exp = np.concatenate(pieces) if pieces else np.zeros(2400, dtype=np.float32)
        sf.write(str(exp_wav_path), wav_exp, 24000, subtype="PCM_16")
        exp_gen_s = round(time.perf_counter() - t1, 2)

        # 3. Objective acoustic comparison
        metrics = {
            "test_script": TEST_SCRIPT,
            "baseline_gen_seconds": base_gen_s,
            "experimental_gen_seconds": exp_gen_s,
            "planned_turns": [t.__dict__ for t in turns],
            "baseline_metrics": analyze_file(baseline_wav_path),
            "experimental_metrics": analyze_file(exp_wav_path),
        }
        (OUT_DIR / "comparison_metrics.json").write_text(json.dumps(metrics, indent=2, ensure_ascii=False))
        print(json.dumps(metrics, indent=2, ensure_ascii=False))
        return 0
    finally:
        engine.close()


if __name__ == "__main__":
    raise SystemExit(main())
