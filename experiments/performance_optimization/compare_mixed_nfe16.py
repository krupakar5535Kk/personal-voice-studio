#!/usr/bin/env python3
"""Controlled NFE32 vs NFE16 check for mixed Telugu-English text (seed=42)."""

from __future__ import annotations

import json
import random
import resource
import sys
import time
import types
from pathlib import Path

import numpy as np
import soundfile as sf
import torch

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT))
sys.path.insert(0, str(REPO_ROOT / "experiments" / "expressive_telugu"))
sys.path.insert(0, str(REPO_ROOT / "src" / "SPRING_F5"))

from analyze_audio import analyze_file  # noqa: E402
from backend.app.config import AppSettings  # noqa: E402
from text_and_prosody import load_vocab_set, normalize_telugu_text  # noqa: E402

OUT_DIR = REPO_ROOT / "experiments" / "performance_optimization" / "outputs"
MIXED_TEXT = "హలో కృపాకర్, how are you? ఈరోజు మీటింగ్ బాగుంది."
SEED = 42

TELUGU_REF_WAV = (
    REPO_ROOT
    / "data/voice_profiles/vp_7b986bdd8d5840f7/originals/rec_937780861116485a_telugu_ref_7e.wav"
)
TELUGU_REF_TEXT = (
    "మళ్లీ అక్కడి నుండి చూస్తే దూరం నుంచి ఓ నీళ్లు ఉన్నట్టు కనిపిస్తుంది. "
    "మళ్లీ దగ్గరికి వెళ్తే అక్కడ వాటర్ లేవు."
)


def main() -> int:
    if "f5_tts.model.trainer" not in sys.modules:
        t = types.ModuleType("f5_tts.model.trainer")
        t.Trainer = object
        sys.modules["f5_tts.model.trainer"] = t
    if "matplotlib" not in sys.modules:
        m = types.ModuleType("matplotlib")
        m.use = lambda *a, **k: None
        sys.modules["matplotlib"] = m
        sys.modules["matplotlib.pylab"] = types.ModuleType("matplotlib.pylab")
    if not hasattr(torch, "xpu"):
        torch.xpu = types.SimpleNamespace(is_available=lambda: False)

    from f5_tts.infer import utils_infer
    from f5_tts.model.backbones.dit import DiT

    utils_infer.transcribe = lambda *a, **k: (_ for _ in ()).throw(RuntimeError("Disabled"))
    settings = AppSettings()
    vocab = load_vocab_set(settings.vocab_path)
    norm_text = normalize_telugu_text(MIXED_TEXT, vocab=vocab)

    torch.set_num_threads(6)
    ema = utils_infer.load_model(
        DiT,
        dict(dim=1024, depth=22, heads=16, ff_mult=2, text_dim=512, conv_layers=4, text_mask_padding=True),
        str(settings.ema_safetensors_path),
        mel_spec_type="vocos",
        vocab_file=str(settings.vocab_path),
        ode_method="euler",
        use_ema=True,
        device="cpu",
    )
    ema.eval()
    voc = utils_infer.load_vocoder(vocoder_name="vocos", is_local=True, local_path=str(settings.vocos_dir), device="cpu")
    ref_a, ref_t = utils_infer.preprocess_ref_audio_text(str(TELUGU_REF_WAV), TELUGU_REF_TEXT)

    out = []
    for nfe in (32, 16):
        random.seed(SEED)
        np.random.seed(SEED)
        torch.default_generator.manual_seed(SEED)
        t0 = time.perf_counter()
        wav, sr, _ = utils_infer.infer_process(
            ref_a, ref_t, norm_text, ema, voc,
            mel_spec_type="vocos", nfe_step=nfe, cfg_strength=2.0,
            sway_sampling_coef=-1.0, speed=1.0, target_rms=0.1,
            cross_fade_duration=0.15, device="cpu", lang="te",
        )
        gen_s = round(time.perf_counter() - t0, 2)
        arr = np.asarray(wav, dtype=np.float32)
        wav_path = OUT_DIR / f"mixed_nfe{nfe}.wav"
        sf.write(str(wav_path), arr, sr, subtype="PCM_16")
        dur_s = round(len(arr) / sr, 3)
        out.append({
            "nfe_step": nfe,
            "wav_path": str(wav_path),
            "gen_seconds": gen_s,
            "audio_duration_s": dur_s,
            "rtf": round(gen_s / max(0.01, dur_s), 2),
            "has_nan": bool(np.isnan(arr).any() or np.isinf(arr).any()),
            "peak_rss_mb": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / (1024.0 * 1024.0), 1),
            "acoustic": analyze_file(wav_path),
        })
    (OUT_DIR / "mixed_nfe_comparison.json").write_text(json.dumps(out, indent=2, ensure_ascii=False))
    print(json.dumps(out, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
