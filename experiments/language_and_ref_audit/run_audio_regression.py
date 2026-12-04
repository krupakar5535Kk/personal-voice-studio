#!/usr/bin/env python3
"""
Priority 1, 2, 3, 5 Real-Audio Regression & Bottleneck Profiling Suite (NFE16, CPU).

Tests through production VoiceEngineService (with new text_service + language validation):
1. Reference optimization comparison on affected script (david 11.35s true ref, david 6.80s true ref, Krupakar 6.66s te ref)
2. Telugu-only conversational question & answer
3. English-only
4. Telugu containing English words
5. English containing Telugu words
6. Telugu containing numbers (2026, 10)
7. Explicit English selection overriding auto on mixed/number text
"""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import numpy as np
import soundfile as sf
import torch

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT))

from backend.app.config import AppSettings  # noqa: E402
from backend.app.services.voice_engine import VoiceEngineService  # noqa: E402

OUT_DIR = REPO_ROOT / "experiments" / "language_and_ref_audit" / "outputs"

DAVID_OPT_11S_WAV = REPO_ROOT / "experiments/language_and_ref_audit/david_opt_0_11s.wav"
DAVID_OPT_11S_TEXT = (
    "Pay scale general గా ఎట్లా ఉంటుందంటే, ఒక month లో thirty days ఉంటాయి, "
    "ఒక month లో thirty one days ఉంటాయి. So దానికి equal గా వాళ్ళకి payment రావాలి అనంటే."
)

DAVID_OPT_7S_WAV = REPO_ROOT / "experiments/language_and_ref_audit/david_opt_0_7s.wav"
DAVID_OPT_7S_TEXT = (
    "Pay scale general గా ఎట్లా ఉంటుందంటే, ఒక month లో thirty days ఉంటాయి, "
    "ఒక month లో thirty one days ఉంటాయి."
)

TE_REF_WAV = REPO_ROOT / "data/voice_profiles/vp_7b986bdd8d5840f7/processed/rec_937780861116485a_24k_mono.wav"
TE_REF_TEXT = (
    "మళ్లీ అక్కడి నుండి చూస్తే దూరం నుంచి ఓ నీళ్లు ఉన్నట్టు కనిపిస్తుంది. "
    "మళ్లీ దగ్గరికి వెళ్తే అక్కడ వాటర్ లేవు."
)

EN_REF_WAV = REPO_ROOT / "data/voice_profiles/vp_7b986bdd8d5840f7/processed/rec_7f454589336e453e_24k_mono.wav"
EN_REF_TEXT = (
    "The season changed, and winter arrived. Andy had plenty of food and warm home, "
    "but poor Greg was shivering and starving, cold with nothing to eat."
)

CASES = [
    {
        "id": "ref_david_11s_affected_script",
        "purpose": "Priority 2 ref opt (david 11.35s matching transcript) on job_6e172b8e9a21 script",
        "ref_wav": DAVID_OPT_11S_WAV,
        "ref_text": DAVID_OPT_11S_TEXT,
        "ref_lang": "te",
        "gen_text": "హలో కృపాకర్, ఈరోజు వాయిస్ టెస్ట్ చాలా బాగుంది.",
        "language": "te",
    },
    {
        "id": "ref_david_7s_affected_script",
        "purpose": "Priority 2 ref opt (david 6.80s matching transcript) on job_6e172b8e9a21 script",
        "ref_wav": DAVID_OPT_7S_WAV,
        "ref_text": DAVID_OPT_7S_TEXT,
        "ref_lang": "te",
        "gen_text": "హలో కృపాకర్, ఈరోజు వాయిస్ టెస్ట్ చాలా బాగుంది.",
        "language": "te",
    },
    {
        "id": "reg_telugu_question_answer",
        "purpose": "Telugu-only question and conversational reply",
        "ref_wav": TE_REF_WAV,
        "ref_text": TE_REF_TEXT,
        "ref_lang": "te",
        "gen_text": "నువ్వు ఎక్కడికి పోతున్నావు? నేను ఇక్కడికి వెళ్లి వస్తా.",
        "language": "te",
    },
    {
        "id": "reg_english_only",
        "purpose": "English-only NFE16 verification",
        "ref_wav": EN_REF_WAV,
        "ref_text": EN_REF_TEXT,
        "ref_lang": "en",
        "gen_text": "Hello Krupakar, your voice engine test passed cleanly today.",
        "language": "en",
    },
    {
        "id": "reg_te_with_english_words",
        "purpose": "Telugu script containing English words",
        "ref_wav": TE_REF_WAV,
        "ref_text": TE_REF_TEXT,
        "ref_lang": "te",
        "gen_text": "హలో కృపాకర్, how are you? ఈరోజు మీటింగ్ చాలా బాగుంది.",
        "language": "te",
    },
    {
        "id": "reg_en_with_telugu_words",
        "purpose": "English script containing Telugu words",
        "ref_wav": EN_REF_WAV,
        "ref_text": EN_REF_TEXT,
        "ref_lang": "en",
        "gen_text": "Please finish the report and త్వరగా పంపండి.",
        "language": "en",
    },
    {
        "id": "reg_telugu_with_numbers",
        "purpose": "Telugu script containing numbers (2026, 10)",
        "ref_wav": TE_REF_WAV,
        "ref_text": TE_REF_TEXT,
        "ref_lang": "te",
        "gen_text": "ఈరోజు 2026లో మీటింగ్ 10 గంటలకు ఉంది.",
        "language": "te",
    },
    {
        "id": "reg_explicit_en_numbers",
        "purpose": "Explicit English selection keeps numbers in English",
        "ref_wav": EN_REF_WAV,
        "ref_text": EN_REF_TEXT,
        "ref_lang": "en",
        "gen_text": "Release 16 completed in 2026.",
        "language": "en",
    },
]


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    settings = AppSettings()
    engine = VoiceEngineService(settings)
    engine.initialize()
    if not engine.ready:
        print(f"ENGINE_INIT_FAILED: {engine.status} {engine.error_message}", file=sys.stderr)
        return 2

    results: list[dict] = []
    try:
        for case in CASES:
            out_wav = OUT_DIR / f"{case['id']}.wav"
            ref_info = sf.info(str(case["ref_wav"]))
            torch.manual_seed(42)
            t0 = time.perf_counter()
            audio_dur = engine.synthesize_segment(
                ref_wav_path=case["ref_wav"],
                ref_transcript=case["ref_text"],
                gen_text=case["gen_text"],
                language=case["language"],
                output_wav_path=out_wav,
                ref_language=case["ref_lang"],
            )
            gen_time_s = round(time.perf_counter() - t0, 3)
            y, sr = sf.read(str(out_wav), dtype="float32")
            rms = float(np.sqrt(np.mean(y**2))) if len(y) else 0.0
            rms_dbfs = round(float(20.0 * np.log10(rms + 1e-12)), 2)
            peak = round(float(np.max(np.abs(y))) if len(y) else 0.0, 4)
            has_nan = bool(np.isnan(y).any() or np.isinf(y).any())

            row = {
                "id": case["id"],
                "purpose": case["purpose"],
                "language": case["language"],
                "ref_wav": case["ref_wav"].name,
                "ref_duration_s": round(float(ref_info.duration), 3),
                "audio_duration_s": round(float(audio_dur), 3),
                "generation_time_s": gen_time_s,
                "rtf": round(gen_time_s / max(audio_dur, 0.01), 2),
                "sample_rate": sr,
                "rms_dbfs": rms_dbfs,
                "peak": peak,
                "has_nan": has_nan,
                "output_path": str(out_wav),
            }
            results.append(row)
            print("DONE:", json.dumps(row, ensure_ascii=False), flush=True)
    finally:
        engine.close()

    summary_path = OUT_DIR / "regression_results.json"
    summary_path.write_text(
        json.dumps(
            {
                "nfe_step": engine.config.nfe_step,
                "cfg_strength": engine.config.cfg_strength,
                "speed": engine.config.speed,
                "ode_method": engine.config.ode_method,
                "torch_threads": torch.get_num_threads(),
                "engine_load_s": engine.load_duration_seconds,
                "results": results,
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    print("WROTE_SUMMARY:", summary_path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
