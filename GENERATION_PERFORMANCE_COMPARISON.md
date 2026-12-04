# Generation Performance Comparison (Phase 4 Stage 3)

**Raw Data:** [phase3_benchmark.json](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/performance_optimization/outputs/phase3_benchmark.json)

| Experiment ID | Language | Config | Cold Init (s) | Warm Gen (s) | Audio Dur (s) | RTF | CPU % | Peak RSS (MB) | Notes |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `exp0_baseline_cpu_t6_nfe32` | Telugu | `cpu, t=6, nfe=32` | `5.328` | `243.177` | `2.261` | `107.55` | `554.9%` | `3022.4` | Baseline Stage 7F |
| `exp1_cpu_t12_nfe32` | Telugu | `cpu, t=12, nfe=32` | *(warm)* | `255.567` | `2.261` | `113.03` | `841.9%` | `3022.4` | Slower (HT contention) |
| **`exp2_cpu_t6_nfe16`** | **Telugu** | **`cpu, t=6, nfe=16`** | *(warm)* | **`101.795`** | `2.261` | **`45.02`** | `587.7%` | `3022.4` | **2.39x faster; within 60–120s target** |
| `exp0_baseline_cpu_t6_nfe32` | English | `cpu, t=6, nfe=32` | *(warm)* | `273.058` | `1.355` | `201.52` | `525.1%` | `3022.4` | Baseline Stage 7F |
| `exp1_cpu_t12_nfe32` | English | `cpu, t=12, nfe=32` | *(warm)* | `260.633` | `1.355` | `192.35` | `833.7%` | `3022.4` | Marginal (-4.5%) |
| **`exp2_cpu_t6_nfe16`** | **English** | **`cpu, t=6, nfe=16`** | *(warm)* | **`101.959`** | `1.355` | **`75.25`** | `586.5%` | `3022.4` | **2.68x faster; within 60–120s target** |
| `exp3_mps_nfe32` / `exp4_mps_nfe16` | TE/EN | `mps` | — | — | — | — | — | — | Unsupported (`ComplexFloat` STFT error) |
