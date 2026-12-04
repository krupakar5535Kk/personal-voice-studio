#!/usr/bin/env python3
"""Objective acoustic & prosody analyzer for Stage B comparison."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import librosa
import numpy as np
from pydub import AudioSegment


def _load_24k_mono(path: Path) -> tuple[np.ndarray, int]:
    seg = AudioSegment.from_file(str(path)).set_channels(1).set_frame_rate(24000)
    samples = np.array(seg.get_array_of_samples(), dtype=np.float32)
    max_val = float(1 << (8 * seg.sample_width - 1))
    y = samples / max_val
    return y, 24000


def analyze_file(path: Path) -> dict:
    y, sr = _load_24k_mono(path)
    duration = float(len(y) / sr)
    rms = float(np.sqrt(np.mean(y**2)) + 1e-12)
    rms_dbfs = float(20.0 * np.log10(rms))
    peak = float(np.max(np.abs(y)) + 1e-12)
    peak_dbfs = float(20.0 * np.log10(peak))

    # Silence / speech segmentation (-35 dB relative to peak)
    intervals = librosa.effects.split(y, top_db=32, frame_length=1024, hop_length=256)
    speech_dur = float(sum((end - start) / sr for start, end in intervals))
    silence_dur = max(0.0, duration - speech_dur)

    pauses = []
    for i in range(1, len(intervals)):
        gap = (intervals[i][0] - intervals[i - 1][1]) / sr
        if gap >= 0.08:
            pauses.append(round(float(gap), 3))

    # F0 contour via pYIN (70 Hz to 350 Hz for adult male/conversational range)
    f0, voiced_flag, voiced_probs = librosa.pyin(
        y, fmin=65.0, fmax=360.0, sr=sr, frame_length=2048, hop_length=256
    )
    valid_f0 = f0[~np.isnan(f0)]
    if len(valid_f0) > 4:
        f0_semitones = 12.0 * np.log2(valid_f0 / np.median(valid_f0))
        f0_stats = {
            "voiced_fraction": round(float(len(valid_f0) / max(1, len(f0))), 3),
            "mean_hz": round(float(np.mean(valid_f0)), 2),
            "median_hz": round(float(np.median(valid_f0)), 2),
            "std_hz": round(float(np.std(valid_f0)), 2),
            "p5_hz": round(float(np.percentile(valid_f0, 5)), 2),
            "p95_hz": round(float(np.percentile(valid_f0, 95)), 2),
            "range_semitones_p5_p95": round(
                float(12.0 * np.log2(np.percentile(valid_f0, 95) / max(1.0, np.percentile(valid_f0, 5)))),
                2,
            ),
            "iqr_semitones": round(
                float(np.percentile(f0_semitones, 75) - np.percentile(f0_semitones, 25)), 2
            ),
        }
    else:
        f0_stats = {"voiced_fraction": 0.0}

    # Phrase-level final pitch slope (last 350ms vs preceding 350ms of each phrase >= 0.6s)
    phrase_slopes_st = []
    hop = 256
    for start, end in intervals:
        if (end - start) / sr < 0.6:
            continue
        f_start = start // hop
        f_end = min(len(f0), end // hop)
        seg_f0 = f0[f_start:f_end]
        seg_valid = seg_f0[~np.isnan(seg_f0)]
        if len(seg_valid) >= 12:
            mid = len(seg_valid) // 2
            tail = seg_valid[-max(4, len(seg_valid) // 4) :]
            head = seg_valid[:mid]
            slope_st = 12.0 * np.log2(np.median(tail) / max(1.0, np.median(head)))
            phrase_slopes_st.append(round(float(slope_st), 2))

    # Onset / syllable-nuclei rate (energy peaks per speech second)
    onset_env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=256)
    onsets = librosa.onset.onset_detect(onset_envelope=onset_env, sr=sr, hop_length=256, backtrack=False)
    onset_rate_per_speech_sec = round(float(len(onsets) / max(0.1, speech_dur)), 2)

    # Energy dynamics across voiced frames
    frame_rms = librosa.feature.rms(y=y, frame_length=1024, hop_length=256)[0]
    voiced_rms = frame_rms[frame_rms > (peak * 0.04)]
    rms_db_std = (
        round(float(np.std(20.0 * np.log10(voiced_rms + 1e-12))), 2) if len(voiced_rms) > 0 else 0.0
    )

    return {
        "file": path.name,
        "duration_s": round(duration, 3),
        "speech_s": round(speech_dur, 3),
        "silence_s": round(silence_dur, 3),
        "speech_ratio": round(speech_dur / max(0.01, duration), 3),
        "num_phrases": len(intervals),
        "pauses_s": pauses,
        "mean_pause_s": round(float(np.mean(pauses)), 3) if pauses else 0.0,
        "rms_dbfs": round(rms_dbfs, 2),
        "peak_dbfs": round(peak_dbfs, 2),
        "voiced_rms_std_db": rms_db_std,
        "onset_rate_hz": onset_rate_per_speech_sec,
        "f0": f0_stats,
        "phrase_final_slopes_st": phrase_slopes_st,
    }


def main() -> int:
    targets = [Path(arg) for arg in sys.argv[1:]]
    if not targets:
        print("Usage: analyze_audio.py <wav_or_mp3_path> [...]", file=sys.stderr)
        return 2
    results = []
    for p in targets:
        if not p.exists():
            print(f"MISSING: {p}", file=sys.stderr)
            return 1
        results.append(analyze_file(p))
    print(json.dumps(results, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
