#!/usr/bin/env python3
"""
Phase 3 Generation Speed Optimization R&D Benchmark.

Measures cold-start and warm stage-by-stage performance (init, text norm, ref prep,
DiT sampling, Vocos decoding, stitching/export, RTF, peak RSS MB, CPU %) across:
- Baseline CPU (nfe=32, threads=6)
- CPU thread tuning (threads=12, interop=1)
- Reduced ODE steps (CPU nfe=16)
- AMD Radeon Pro 5300M Metal GPU via PyTorch MPS (nfe=32 and nfe=16, if supported)

Does NOT modify production code, frozen Stage 7F config, checkpoints, or Supabase DB.
"""

from __future__ import annotations

import json
import os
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
SEED = 42

TELUGU_TEXT = "నువ్వు ఎక్కడికి పోతున్నావు?"
ENGLISH_TEXT = "Where are you going?"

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


def _apply_shims() -> None:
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


def _peak_rss_mb() -> float:
    return round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / (1024.0 * 1024.0), 1)


def _cpu_times() -> tuple[float, float]:
    ru = resource.getrusage(resource.RUSAGE_SELF)
    return float(ru.ru_utime), float(ru.ru_stime)


def _load_engine(settings: AppSettings, device: str):
    _apply_shims()
    from f5_tts.infer import utils_infer
    from f5_tts.model.backbones.dit import DiT

    utils_infer.transcribe = lambda *a, **k: (_ for _ in ()).throw(RuntimeError("Disabled"))
    t0 = time.perf_counter()
    ema = utils_infer.load_model(
        DiT,
        dict(dim=1024, depth=22, heads=16, ff_mult=2, text_dim=512, conv_layers=4, text_mask_padding=True),
        str(settings.ema_safetensors_path),
        mel_spec_type="vocos",
        vocab_file=str(settings.vocab_path),
        ode_method="euler",
        use_ema=True,
        device=device,
    )
    ema.eval()
    vocoder = utils_infer.load_vocoder(
        vocoder_name="vocos",
        is_local=True,
        local_path=str(settings.vocos_dir),
        device=device,
    )
    init_s = round(time.perf_counter() - t0, 3)
    return utils_infer, ema, vocoder, init_s


def _timed_infer_one(
    utils_infer,
    ema_model,
    vocoder,
    vocab: set[str],
    ref_wav: Path,
    ref_text: str,
    gen_text: str,
    lang: str,
    device: str,
    nfe_step: int,
    cfg_strength: float,
    out_wav_path: Path,
    ref_cache: dict,
) -> dict:
    import torchaudio
    from f5_tts.model.utils import convert_char_to_pinyin

    random.seed(SEED)
    np.random.seed(SEED)
    torch.default_generator.manual_seed(SEED)

    u0, s0 = _cpu_times()
    wall0 = time.perf_counter()

    # 1. Text normalization
    t_txt0 = time.perf_counter()
    norm_text = normalize_telugu_text(gen_text, vocab=vocab)
    text_norm_s = round(time.perf_counter() - t_txt0, 5)

    # 2. Reference preparation (measured separately on cold vs warm)
    t_ref0 = time.perf_counter()
    cache_key = (str(ref_wav), device)
    if cache_key not in ref_cache:
        ref_a_path, ref_t = utils_infer.preprocess_ref_audio_text(str(ref_wav), ref_text)
        audio, sr = torchaudio.load(ref_a_path)
        if audio.shape[0] > 1:
            audio = torch.mean(audio, dim=0, keepdim=True)
        rms = torch.sqrt(torch.mean(torch.square(audio)))
        if rms < 0.1:
            audio = audio * 0.1 / rms
        if sr != 24000:
            audio = torchaudio.transforms.Resample(sr, 24000)(audio)
        audio = audio.to(device)
        ref_cache[cache_key] = (audio, ref_t, float(rms))
    audio, ref_t, rms = ref_cache[cache_key]
    ref_prep_s = round(time.perf_counter() - t_ref0, 4)

    # 3. DiT CFM sampling
    t_dit0 = time.perf_counter()
    text_list = [ref_t + norm_text]
    final_text_list = convert_char_to_pinyin(text_list)
    hop_length = 256
    ref_audio_len = audio.shape[-1] // hop_length
    duration = ref_audio_len + int(ref_audio_len / len(ref_t) * len(norm_text) / 1.0)
    with torch.inference_mode():
        generated, _ = ema_model.sample(
            cond=audio,
            text=final_text_list,
            duration=duration,
            steps=nfe_step,
            cfg_strength=cfg_strength,
            sway_sampling_coef=-1.0,
        )
        if device == "mps":
            torch.mps.synchronize()
    dit_s = round(time.perf_counter() - t_dit0, 3)

    # 4. Vocos vocoder decode
    t_voc0 = time.perf_counter()
    with torch.inference_mode():
        generated = generated.to(torch.float32)[:, ref_audio_len:, :].permute(0, 2, 1)
        generated_wave = vocoder.decode(generated)
        if rms < 0.1:
            generated_wave = generated_wave * rms / 0.1
        if device == "mps":
            torch.mps.synchronize()
        wav_np = generated_wave.squeeze().cpu().numpy().astype(np.float32)
    vocoder_s = round(time.perf_counter() - t_voc0, 3)

    # 5. Export WAV
    t_exp0 = time.perf_counter()
    out_wav_path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(out_wav_path), wav_np, 24000, subtype="PCM_16")
    export_s = round(time.perf_counter() - t_exp0, 4)

    wall_s = round(time.perf_counter() - wall0, 3)
    u1, s1 = _cpu_times()
    cpu_pct = round(((u1 - u0) + (s1 - s0)) / max(0.01, wall_s) * 100.0, 1)

    audio_dur_s = round(len(wav_np) / 24000.0, 3)
    rtf = round(wall_s / max(0.01, audio_dur_s), 2)
    has_nan = bool(np.isnan(wav_np).any() or np.isinf(wav_np).any())

    return {
        "language": lang,
        "text": norm_text,
        "wav_path": str(out_wav_path),
        "text_norm_s": text_norm_s,
        "ref_prep_s": ref_prep_s,
        "dit_sample_s": dit_s,
        "vocoder_s": vocoder_s,
        "export_s": export_s,
        "total_warm_s": wall_s,
        "audio_duration_s": audio_dur_s,
        "rtf": rtf,
        "cpu_pct": cpu_pct,
        "peak_rss_mb": _peak_rss_mb(),
        "has_nan_or_inf": has_nan,
        "acoustic": analyze_file(out_wav_path),
    }


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    settings = AppSettings()
    vocab = load_vocab_set(settings.vocab_path)
    results: dict = {"hardware": {"cpu": "i7-9750H", "physical_cores": 6, "logical_cores": 12, "ram_gb": 16}, "experiments": []}

    # --- CPU EXPERIMENTS ---
    torch.set_num_threads(6)
    utils_infer, ema_cpu, voc_cpu, cpu_init_s = _load_engine(settings, "cpu")
    cpu_ref_cache: dict = {}

    cpu_configs = [
        ("exp0_baseline_cpu_t6_nfe32", 6, 32),
        ("exp1_cpu_t12_nfe32", 12, 32),
        ("exp2_cpu_t6_nfe16", 6, 16),
    ]
    for exp_id, threads, nfe in cpu_configs:
        torch.set_num_threads(threads)
        # Use fresh cache on baseline cold start, reuse for warm runs
        cache = {} if exp_id == "exp0_baseline_cpu_t6_nfe32" else cpu_ref_cache
        te_res = _timed_infer_one(
            utils_infer, ema_cpu, voc_cpu, vocab,
            TELUGU_REF_WAV, TELUGU_REF_TEXT, TELUGU_TEXT, "te", "cpu", nfe, 2.15,
            OUT_DIR / f"{exp_id}_te.wav", cache,
        )
        if exp_id == "exp0_baseline_cpu_t6_nfe32":
            cpu_ref_cache.update(cache)
        en_res = _timed_infer_one(
            utils_infer, ema_cpu, voc_cpu, vocab,
            ENGLISH_REF_WAV, ENGLISH_REF_TEXT, ENGLISH_TEXT, "en", "cpu", nfe, 2.0,
            OUT_DIR / f"{exp_id}_en.wav", cpu_ref_cache,
        )
        results["experiments"].append({
            "experiment_id": exp_id,
            "device": "cpu",
            "num_threads": threads,
            "nfe_step": nfe,
            "model_init_s": cpu_init_s,
            "telugu": te_res,
            "english": en_res,
        })

    # Free CPU model before testing MPS so RAM stays well under 16 GB
    del ema_cpu, voc_cpu
    import gc
    gc.collect()

    # --- MPS (AMD Radeon Pro 5300M 4 GB) EXPERIMENTS ---
    if torch.backends.mps.is_available():
        try:
            utils_infer_m, ema_mps, voc_mps, mps_init_s = _load_engine(settings, "mps")
            mps_ref_cache: dict = {}
            for exp_id, nfe in [("exp3_mps_nfe32", 32), ("exp4_mps_nfe16", 16)]:
                try:
                    te_res = _timed_infer_one(
                        utils_infer_m, ema_mps, voc_mps, vocab,
                        TELUGU_REF_WAV, TELUGU_REF_TEXT, TELUGU_TEXT, "te", "mps", nfe, 2.15,
                        OUT_DIR / f"{exp_id}_te.wav", mps_ref_cache,
                    )
                    en_res = _timed_infer_one(
                        utils_infer_m, ema_mps, voc_mps, vocab,
                        ENGLISH_REF_WAV, ENGLISH_REF_TEXT, ENGLISH_TEXT, "en", "mps", nfe, 2.0,
                        OUT_DIR / f"{exp_id}_en.wav", mps_ref_cache,
                    )
                    results["experiments"].append({
                        "experiment_id": exp_id,
                        "device": "mps",
                        "nfe_step": nfe,
                        "model_init_s": mps_init_s,
                        "telugu": te_res,
                        "english": en_res,
                    })
                except Exception as exc:
                    results["experiments"].append({
                        "experiment_id": exp_id,
                        "device": "mps",
                        "nfe_step": nfe,
                        "error": f"{type(exc).__name__}: {exc}",
                    })
            del ema_mps, voc_mps
            torch.mps.empty_cache()
        except Exception as exc:
            results["experiments"].append({"experiment_id": "mps_init", "error": f"{type(exc).__name__}: {exc}"})

    (OUT_DIR / "phase3_benchmark.json").write_text(json.dumps(results, indent=2, ensure_ascii=False))
    print(json.dumps(results, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
