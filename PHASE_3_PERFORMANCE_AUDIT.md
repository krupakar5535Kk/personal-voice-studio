# Phase 3 Performance Audit — Personal Voice Studio

**Hardware Verified:** Intel Core i7-9750H @ 2.60 GHz (6 physical / 12 logical cores), 16 GB RAM, macOS, PyTorch `2.2.2` (`mkldnn=True`, `mps_avail=True`).  
**Benchmark Script:** [benchmark_phase3.py](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/performance_optimization/benchmark_phase3.py)  
**Raw Metrics:** [phase3_benchmark.json](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/performance_optimization/outputs/phase3_benchmark.json)

---

## 1. Baseline Stage-by-Stage Breakdown (`exp0_baseline_cpu_t6_nfe32`)

| Stage | Telugu (`2.261s` audio) | English (`1.355s` audio) | Share of Warm Time |
| :--- | :---: | :---: | :---: |
| Cold Model Init (`SPRING_F5` + `Vocos`) | `5.328s` | *(warm reused)* | Cold-start only |
| Text Normalization | `0.00029s` | `0.00004s` | `< 0.01%` |
| Reference Audio Prep (Cold / Warm) | `0.0596s` / `0.0s` | `0.0876s` / `0.0s` | `< 0.04%` |
| **`SPRING_F5` DiT CFM Sampling (`nfe=32`)** | **`243.071s`** | **`272.918s`** | **`99.96%`** |
| `Vocos` 24 kHz Vocoder Decode | `0.045s` | `0.051s` | `0.02%` |
| WAV PCM_16 Export | `0.002s` | `0.0016s` | `< 0.01%` |
| **Total Warm Generation Time** | **`243.177s`** | **`273.058s`** | `100%` |
| **Real-Time Factor (RTF)** | **`107.55x`** | **`201.52x`** | — |
| **Peak RSS Memory / CPU %** | `3022.4 MB` / `554.9%` | `3022.4 MB` / `525.1%` | — |

---

## 2. Primary Bottleneck

`99.96%` of generation latency is inside `ema_model.sample()` (`CFM` + 22-layer `DiT`, `dim=1024, heads=16`): at `nfe_step=32`, Classifier-Free Guidance executes **64 full Transformer forward passes** over concatenated reference + target mel frames on CPU. Text normalization, reference prep, `Vocos` decoding (`45–51 ms`), and WAV export (`1.6–2.0 ms`) are negligible.
