#!/usr/bin/env python3
"""
Phase 2 Expressive Speech R&D: Controlled Telugu & English Variations.

Preserves Phase 1 outputs in outputs/ and writes Phase 2 outputs to outputs/phase2/.
Does NOT modify production code, frozen Stage 7F config, checkpoints, or Supabase DB.
"""

from __future__ import annotations

import json
import random
import sys
import time
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf
import torch

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT))
sys.path.insert(0, str(REPO_ROOT / "experiments" / "expressive_telugu"))
sys.path.insert(0, str(REPO_ROOT / "src" / "SPRING_F5"))

from analyze_audio import analyze_file  # noqa: E402
from backend.app.config import AppSettings  # noqa: E402
from backend.app.services.voice_engine import VoiceEngineService  # noqa: E402
from text_and_prosody import load_vocab_set, plan_conversational_prosody  # noqa: E402

TELUGU_SCRIPT = "నువ్వు ఎక్కడికి పోతున్నావు?\n\nనేను ఇక్కడికి వెళ్లి వస్తా."
ENGLISH_SCRIPT = "Where are you going?\n\nI will just go here and come right back."

TELUGU_REF_WAV = (
    REPO_ROOT
    / "data/voice_profiles/vp_7b986bdd8d5840f7/originals/rec_937780861116485a_telugu_ref_7e.wav"
)
TELUGU_REF_TEXT = (
    "మళ్లీ అక్కడి నుండి చూస్తే దూరం నుంచి ఓ నీళ్లు ఉన్నట్టు కనిపిస్తుంది. "
    "మళ్లీ దగ్గరికి వెళ్తే అక్కడ వాటర్ లేవు."
)

ENGLISH_REF_WAV = (
    REPO_ROOT
    / "data/voice_profiles/vp_7b986bdd8d5840f7/originals/rec_7f454589336e453e_english_ref_7e.wav"
)
ENGLISH_REF_TEXT = (
    "The season changed, and winter arrived. Andy had plenty of food and warm home, "
    "but poor Greg was shivering and starving, cold with nothing to eat."
)

PHASE2_DIR = REPO_ROOT / "experiments" / "expressive_telugu" / "outputs" / "phase2"
SEED = 42


def _apply_edge_fade(wav: np.ndarray, sr: int = 24000, fade_ms: int = 12) -> np.ndarray:
    n = int(sr * fade_ms / 1000)
    if len(wav) <= 2 * n or n <= 0:
        return wav
    out = wav.copy()
    ramp = np.linspace(0.0, 1.0, n, dtype=out.dtype)
    out[:n] *= ramp
    out[-n:] *= ramp[::-1]
    return out


def _trim_silence_tight(wav: np.ndarray, sr: int = 24000, keep_pad_ms: int = 45) -> np.ndarray:
    """Trim excess leading/trailing silence produced by diffusion tail while preserving natural release."""
    _, idx = librosa.effects.trim(wav, top_db=36, frame_length=1024, hop_length=256)
    pad = int(sr * keep_pad_ms / 1000)
    start = max(0, int(idx[0]) - pad)
    end = min(len(wav), int(idx[1]) + pad)
    return wav[start:end]


def _stitch_turns(
    turn_waves: list[np.ndarray],
    pause_ms: int,
    trim_edges: bool,
    sr: int = 24000,
) -> np.ndarray:
    pieces: list[np.ndarray] = []
    for i, w in enumerate(turn_waves):
        arr = np.asarray(w, dtype=np.float32)
        if trim_edges:
            arr = _trim_silence_tight(arr, sr=sr, keep_pad_ms=45)
        arr = _apply_edge_fade(arr, sr=sr, fade_ms=12)
        pieces.append(arr)
        if i < len(turn_waves) - 1 and pause_ms > 0:
            pieces.append(np.zeros(int(sr * pause_ms / 1000), dtype=np.float32))
    return np.concatenate(pieces) if pieces else np.zeros(2400, dtype=np.float32)


def _infer_turn(
    engine: VoiceEngineService,
    ref_a: str,
    ref_t: str,
    text: str,
    lang: str,
    cfg_strength: float,
    speed: float,
    sway_sampling_coef: float,
) -> tuple[np.ndarray, float]:
    random.seed(SEED)
    np.random.seed(SEED)
    torch.default_generator.manual_seed(SEED)
    t0 = time.perf_counter()
    wav, _, _ = engine._utils_infer.infer_process(
        ref_a,
        ref_t,
        text,
        engine._ema_model,
        engine._vocoder,
        mel_spec_type=engine.config.mel_spec_type,
        nfe_step=32,
        cfg_strength=cfg_strength,
        sway_sampling_coef=sway_sampling_coef,
        speed=speed,
        target_rms=0.1,
        cross_fade_duration=0.15,
        device="cpu",
        lang=lang,
    )
    return np.asarray(wav, dtype=np.float32), round(time.perf_counter() - t0, 2)


def main() -> int:
    te_dir = PHASE2_DIR / "telugu"
    en_dir = PHASE2_DIR / "english"
    te_dir.mkdir(parents=True, exist_ok=True)
    en_dir.mkdir(parents=True, exist_ok=True)

    settings = AppSettings()
    engine = VoiceEngineService(settings)
    engine.initialize()
    if not engine.ready or engine._utils_infer is None:
        print(f"ERROR: Engine init failed: {engine.status} {engine.error_message}", file=sys.stderr)
        return 2

    records: list[dict] = []
    try:
        utils_infer = engine._utils_infer
        vocab = load_vocab_set(settings.vocab_path)

        ref_a_te, ref_t_te = utils_infer.preprocess_ref_audio_text(str(TELUGU_REF_WAV), TELUGU_REF_TEXT)
        ref_a_en, ref_t_en = utils_infer.preprocess_ref_audio_text(str(ENGLISH_REF_WAV), ENGLISH_REF_TEXT)

        te_turns = plan_conversational_prosody(TELUGU_SCRIPT, vocab=vocab)
        en_turns = plan_conversational_prosody(ENGLISH_SCRIPT, vocab=vocab)

        # --- TELUGU VARIATIONS (same speaker: Krupakar Telugu ref) ---
        # T1 & T2 share raw turn synthesis (cfg=2.15, sway=-1.0, speed=1.03/0.97, seed=42)
        t_w0, t_g0 = _infer_turn(engine, ref_a_te, ref_t_te, te_turns[0].text, "te", 2.15, 1.03, -1.0)
        t_w1, t_g1 = _infer_turn(engine, ref_a_te, ref_t_te, te_turns[1].text, "te", 2.15, 0.97, -1.0)
        t_gen_shared = round(t_g0 + t_g1, 2)

        te_v1_path = te_dir / "te_v1_phase1_seeded.wav"
        sf.write(str(te_v1_path), _stitch_turns([t_w0, t_w1], pause_ms=320, trim_edges=False), 24000, subtype="PCM_16")
        records.append({
            "experiment_id": "te_v1_phase1_seeded",
            "language": "te",
            "reference": TELUGU_REF_WAV.name,
            "settings": {"cfg_strength": 2.15, "sway_sampling_coef": -1.0, "speed": [1.03, 0.97], "pause_ms": 320, "trim_edges": False, "seed": SEED},
            "generation_seconds": t_gen_shared,
            "metrics": analyze_file(te_v1_path),
        })

        te_v2_path = te_dir / "te_v2_tight_turn_pause.wav"
        sf.write(str(te_v2_path), _stitch_turns([t_w0, t_w1], pause_ms=220, trim_edges=True), 24000, subtype="PCM_16")
        records.append({
            "experiment_id": "te_v2_tight_turn_pause",
            "language": "te",
            "reference": TELUGU_REF_WAV.name,
            "settings": {"cfg_strength": 2.15, "sway_sampling_coef": -1.0, "speed": [1.03, 0.97], "pause_ms": 220, "trim_edges": True, "seed": SEED},
            "generation_seconds": t_gen_shared,
            "metrics": analyze_file(te_v2_path),
        })

        # T3: Lower CFG (1.75) with tight turn pause
        t3_w0, t3_g0 = _infer_turn(engine, ref_a_te, ref_t_te, te_turns[0].text, "te", 1.75, 1.03, -1.0)
        t3_w1, t3_g1 = _infer_turn(engine, ref_a_te, ref_t_te, te_turns[1].text, "te", 1.75, 0.97, -1.0)
        te_v3_path = te_dir / "te_v3_relaxed_cfg_1_75.wav"
        sf.write(str(te_v3_path), _stitch_turns([t3_w0, t3_w1], pause_ms=220, trim_edges=True), 24000, subtype="PCM_16")
        records.append({
            "experiment_id": "te_v3_relaxed_cfg_1_75",
            "language": "te",
            "reference": TELUGU_REF_WAV.name,
            "settings": {"cfg_strength": 1.75, "sway_sampling_coef": -1.0, "speed": [1.03, 0.97], "pause_ms": 220, "trim_edges": True, "seed": SEED},
            "generation_seconds": round(t3_g0 + t3_g1, 2),
            "metrics": analyze_file(te_v3_path),
        })

        # T4: Sway sampling -0.5 with cfg=2.15 and tight turn pause
        t4_w0, t4_g0 = _infer_turn(engine, ref_a_te, ref_t_te, te_turns[0].text, "te", 2.15, 1.03, -0.5)
        t4_w1, t4_g1 = _infer_turn(engine, ref_a_te, ref_t_te, te_turns[1].text, "te", 2.15, 0.97, -0.5)
        te_v4_path = te_dir / "te_v4_sway_neg0_5.wav"
        sf.write(str(te_v4_path), _stitch_turns([t4_w0, t4_w1], pause_ms=220, trim_edges=True), 24000, subtype="PCM_16")
        records.append({
            "experiment_id": "te_v4_sway_neg0_5",
            "language": "te",
            "reference": TELUGU_REF_WAV.name,
            "settings": {"cfg_strength": 2.15, "sway_sampling_coef": -0.5, "speed": [1.03, 0.97], "pause_ms": 220, "trim_edges": True, "seed": SEED},
            "generation_seconds": round(t4_g0 + t4_g1, 2),
            "metrics": analyze_file(te_v4_path),
        })

        # --- ENGLISH VALIDATION (same speaker: Krupakar English ref) ---
        # E0: Baseline single raw call Stage 7F
        e0_w, e0_g = _infer_turn(engine, ref_a_en, ref_t_en, ENGLISH_SCRIPT, "en", 2.0, 1.0, -1.0)
        en_v0_path = en_dir / "en_v0_baseline.wav"
        sf.write(str(en_v0_path), e0_w, 24000, subtype="PCM_16")
        records.append({
            "experiment_id": "en_v0_baseline",
            "language": "en",
            "reference": ENGLISH_REF_WAV.name,
            "settings": {"cfg_strength": 2.0, "sway_sampling_coef": -1.0, "speed": 1.0, "pause_ms": "model_default", "seed": SEED},
            "generation_seconds": e0_g,
            "metrics": analyze_file(en_v0_path),
        })

        # E1: Turn-planned + tight 220ms pause + cfg=2.15
        e1_w0, e1_g0 = _infer_turn(engine, ref_a_en, ref_t_en, en_turns[0].text, "en", 2.15, 1.03, -1.0)
        e1_w1, e1_g1 = _infer_turn(engine, ref_a_en, ref_t_en, en_turns[1].text, "en", 2.15, 0.97, -1.0)
        en_v1_path = en_dir / "en_v1_turn_planned_tight.wav"
        sf.write(str(en_v1_path), _stitch_turns([e1_w0, e1_w1], pause_ms=220, trim_edges=True), 24000, subtype="PCM_16")
        records.append({
            "experiment_id": "en_v1_turn_planned_tight",
            "language": "en",
            "reference": ENGLISH_REF_WAV.name,
            "settings": {"cfg_strength": 2.15, "sway_sampling_coef": -1.0, "speed": [1.03, 0.97], "pause_ms": 220, "trim_edges": True, "seed": SEED},
            "generation_seconds": round(e1_g0 + e1_g1, 2),
            "metrics": analyze_file(en_v1_path),
        })

        summary = {
            "telugu_script": TELUGU_SCRIPT,
            "english_script": ENGLISH_SCRIPT,
            "experiments": records,
        }
        (PHASE2_DIR / "phase2_metrics.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False))
        print(json.dumps(summary, indent=2, ensure_ascii=False))
        return 0
    finally:
        engine.close()


if __name__ == "__main__":
    raise SystemExit(main())
