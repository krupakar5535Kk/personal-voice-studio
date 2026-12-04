# Phase 3 Performance Experiment Comparison

**Directory:** `experiments/performance_optimization/outputs/`  
**Seed:** `42` | **Sample Rate:** `24000 Hz` Mono `PCM_16`

---

## 1. Telugu (`నువ్వు ఎక్కడికి పోతున్నావు?`, `2.261s` output)

| Experiment ID | Device / Threads / NFE | Warm Gen Time (s) | RTF | CPU % | Peak RSS (MB) | F0 Mean / Std (Hz) | F0 Range / IQR (st) | Status |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `exp0_baseline_cpu_t6_nfe32` | `cpu`, `t=6`, `nfe=32` | `243.177` | `107.55` | `554.9%` | `3022.4` | `211.40 / 37.57` | `9.73 / 4.97` | Baseline |
| `exp1_cpu_t12_nfe32` | `cpu`, `t=12`, `nfe=32` | `255.567` | `113.03` | `841.9%` | `3022.4` | `211.40 / 37.57` | `9.73 / 4.97` | Slower (+5.1% contention) |
| **`exp2_cpu_t6_nfe16`** | `cpu`, `t=6`, **`nfe=16`** | **`101.795`** | **`45.02`** | `587.7%` | `3022.4` | `210.26 / 37.72` | `9.71 / 5.10` | **2.39x Faster (-58.1%)** |
| `exp3_mps_nfe32` | `mps`, `nfe=32` | — | — | — | — | — | — | Failed (`ComplexFloat` unsupported) |
| `exp4_mps_nfe16` | `mps`, `nfe=16` | — | — | — | — | — | — | Failed (`ComplexFloat` unsupported) |

---

## 2. English (`Where are you going?`, `1.355s` output)

| Experiment ID | Device / Threads / NFE | Warm Gen Time (s) | RTF | CPU % | Peak RSS (MB) | F0 Mean / Std (Hz) | F0 Range / IQR (st) | Status |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `exp0_baseline_cpu_t6_nfe32` | `cpu`, `t=6`, `nfe=32` | `273.058` | `201.52` | `525.1%` | `3022.4` | `182.04 / 16.52` | `4.82 / 1.50` | Baseline |
| `exp1_cpu_t12_nfe32` | `cpu`, `t=12`, `nfe=32` | `260.633` | `192.35` | `833.7%` | `3022.4` | `180.78 / 16.52` | `4.82 / 1.50` | Marginal (-4.5%, high CPU) |
| **`exp2_cpu_t6_nfe16`** | `cpu`, `t=6`, **`nfe=16`** | **`101.959`** | **`75.25`** | `586.5%` | `3022.4` | `180.49 / 15.80` | `4.64 / 1.10` | **2.68x Faster (-62.7%)** |

---

## 3. Generated WAV Paths

- [exp0_baseline_cpu_t6_nfe32_te.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/performance_optimization/outputs/exp0_baseline_cpu_t6_nfe32_te.wav)
- [exp0_baseline_cpu_t6_nfe32_en.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/performance_optimization/outputs/exp0_baseline_cpu_t6_nfe32_en.wav)
- [exp1_cpu_t12_nfe32_te.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/performance_optimization/outputs/exp1_cpu_t12_nfe32_te.wav)
- [exp1_cpu_t12_nfe32_en.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/performance_optimization/outputs/exp1_cpu_t12_nfe32_en.wav)
- [exp2_cpu_t6_nfe16_te.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/performance_optimization/outputs/exp2_cpu_t6_nfe16_te.wav)
- [exp2_cpu_t6_nfe16_en.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/performance_optimization/outputs/exp2_cpu_t6_nfe16_en.wav)
