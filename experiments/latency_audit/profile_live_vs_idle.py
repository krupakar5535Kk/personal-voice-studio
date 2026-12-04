#!/usr/bin/env python3
"""
Measure exact CPU latency breakdown, thermal state, memory pressure, Chrome/desktop CPU contention,
effective PyTorch CPU core utilization (rusage / wall), and thread count (6 vs 4) on Intel i7-9750H.
"""

from __future__ import annotations

import json
import os
import resource
import subprocess
import sys
import threading
import time
from pathlib import Path

import soundfile as sf
import torch

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT))

from backend.app.config import AppSettings  # noqa: E402
from backend.app.services.voice_engine import VoiceEngineService  # noqa: E402

OUT_DIR = REPO_ROOT / "experiments" / "latency_audit"
REF_WAV = REPO_ROOT / "data/voice_profiles/vp_7b986bdd8d5840f7/processed/rec_7f454589336e453e_24k_mono.wav"
REF_TEXT = (
    "The season changed, and winter arrived. Andy had plenty of food and warm home, "
    "but poor Greg was shivering and starving, cold with nothing to eat."
)
GEN_TEXT = "Hello Krupakar, release 16 test passed cleanly."


def _read_sysctl(key: str) -> str:
    p = subprocess.run(["sysctl", "-n", key], capture_output=True, text=True, check=False)
    return p.stdout.strip()


def _sample_system_stats() -> dict:
    therm = _read_sysctl("machdep.xcpm.cpu_thermal_level")
    ps = subprocess.run(
        ["ps", "-Ao", "pid,%cpu,rss,comm"],
        capture_output=True,
        text=True,
        check=False,
    )
    chrome_cpu = 0.0
    chrome_rss_mb = 0.0
    agy_cpu = 0.0
    other_cpu = 0.0
    my_pid = str(os.getpid())
    my_cpu = 0.0
    for line in ps.stdout.splitlines()[1:]:
        parts = line.split(None, 3)
        if len(parts) < 4:
            continue
        pid, cpu_s, rss_s, comm = parts
        try:
            cpu = float(cpu_s)
            rss_mb = int(rss_s) / 1024.0
        except ValueError:
            continue
        if pid == my_pid:
            my_cpu = cpu
        elif "Chrome" in comm:
            chrome_cpu += cpu
            chrome_rss_mb += rss_mb
        elif "Antigravity" in comm:
            agy_cpu += cpu
        else:
            other_cpu += cpu

    vm = subprocess.run(["vm_stat"], capture_output=True, text=True, check=False).stdout
    swapouts = ""
    for line in vm.splitlines():
        if "Pageouts" in line or "Swapouts" in line or "Pages free" in line:
            swapouts += line.strip() + " "

    return {
        "thermal_level": int(therm) if therm.isdigit() else therm,
        "python_cpu_pct": round(my_cpu, 1),
        "chrome_cpu_pct": round(chrome_cpu, 1),
        "chrome_rss_mb": round(chrome_rss_mb, 1),
        "antigravity_cpu_pct": round(agy_cpu, 1),
        "other_cpu_pct": round(other_cpu, 1),
        "vm_summary": swapouts.strip(),
    }


def _profile_case(engine: VoiceEngineService, threads: int, tag: str) -> dict:
    torch.set_num_threads(threads)
    out_wav = OUT_DIR / f"profile_{tag}.wav"
    samples: list[dict] = []
    stop_ev = threading.Event()

    def _sampler() -> None:
        while not stop_ev.is_set():
            samples.append(_sample_system_stats())
            stop_ev.wait(10.0)

    sampler_t = threading.Thread(target=_sampler, daemon=True)
    before_stats = _sample_system_stats()
    ru0 = resource.getrusage(resource.RUSAGE_SELF)
    t_wall0 = time.perf_counter()

    # Clear ref cache to measure cold preprocess once, or time separately
    utils_infer = engine._utils_infer
    utils_infer._ref_audio_cache.clear()
    t_pre0 = time.perf_counter()
    prepared_text = GEN_TEXT
    ref_a, ref_t = utils_infer.preprocess_ref_audio_text(str(REF_WAV), REF_TEXT)
    t_pre_s = round(time.perf_counter() - t_pre0, 3)

    sampler_t.start()
    t_synth0 = time.perf_counter()
    dur_s = engine.synthesize_segment(
        ref_wav_path=REF_WAV,
        ref_transcript=REF_TEXT,
        gen_text=prepared_text,
        language="en",
        output_wav_path=out_wav,
        ref_language="en",
    )
    synth_wall_s = round(time.perf_counter() - t_synth0, 3)
    stop_ev.set()
    sampler_t.join(timeout=2.0)

    total_wall_s = round(time.perf_counter() - t_wall0, 3)
    ru1 = resource.getrusage(resource.RUSAGE_SELF)
    after_stats = _sample_system_stats()

    utime_s = round(ru1.ru_utime - ru0.ru_utime, 3)
    stime_s = round(ru1.ru_stime - ru0.ru_stime, 3)
    effective_cores = round((utime_s + stime_s) / max(synth_wall_s, 0.01), 2)
    avg_thermal = (
        round(sum(s["thermal_level"] for s in samples if isinstance(s["thermal_level"], int)) / len(samples), 1)
        if samples
        else None
    )
    avg_chrome_cpu = round(sum(s["chrome_cpu_pct"] for s in samples) / len(samples), 1) if samples else 0.0
    avg_agy_cpu = round(sum(s["antigravity_cpu_pct"] for s in samples) / len(samples), 1) if samples else 0.0
    avg_py_cpu = round(sum(s["python_cpu_pct"] for s in samples) / len(samples), 1) if samples else 0.0

    return {
        "tag": tag,
        "torch_threads": threads,
        "preprocess_cold_s": t_pre_s,
        "synth_wall_s": synth_wall_s,
        "total_wall_s": total_wall_s,
        "audio_dur_s": round(dur_s, 3),
        "utime_s": utime_s,
        "stime_s": stime_s,
        "effective_cores": effective_cores,
        "avg_python_cpu_pct": avg_py_cpu,
        "avg_chrome_cpu_pct": avg_chrome_cpu,
        "avg_antigravity_cpu_pct": avg_agy_cpu,
        "thermal_before": before_stats["thermal_level"],
        "thermal_avg": avg_thermal,
        "thermal_after": after_stats["thermal_level"],
        "peak_rss_mb": round(ru1.ru_maxrss / (1024 * 1024), 1),
        "samples": samples,
    }


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    settings = AppSettings()
    engine = VoiceEngineService(settings)
    t_init0 = time.perf_counter()
    engine.initialize()
    init_s = round(time.perf_counter() - t_init0, 3)
    if not engine.ready:
        print("INIT_FAILED:", engine.status, engine.error_message, file=sys.stderr)
        return 2

    results = []
    try:
        for threads, tag in [(6, "t6_default"), (4, "t4_reduced_contention")]:
            res = _profile_case(engine, threads, tag)
            res["init_s"] = init_s
            results.append(res)
            print("PROFILE:", json.dumps({k: v for k, v in res.items() if k != "samples"}), flush=True)
    finally:
        engine.close()

    (OUT_DIR / "profile_results.json").write_text(json.dumps(results, indent=2), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
