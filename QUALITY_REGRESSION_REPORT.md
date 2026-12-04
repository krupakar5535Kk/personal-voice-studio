# Phase 3 Quality Regression Report

**Compared Pairs:** `exp0_baseline_cpu_t6_nfe32` (`nfe=32`) vs `exp2_cpu_t6_nfe16` (`nfe=16`, `2.39x–2.68x` faster).

---

## 1. Acoustic & Integrity Verification

| Metric | `exp0` Telugu (`nfe=32`) | `exp2` Telugu (`nfe=16`) | `exp0` English (`nfe=32`) | `exp2` English (`nfe=16`) |
| :--- | :---: | :---: | :---: | :---: |
| Duration (s) | `2.261` | `2.261` | `1.355` | `1.355` |
| NaN / Inf Samples | `False` | `False` | `False` | `False` |
| RMS / Peak (dBFS) | `-22.95 / -6.50` | `-22.82 / -6.70` | `-24.34 / -6.74` | `-24.77 / -7.03` |
| Voiced RMS Std (dB) | `5.97` | `6.10` | `4.69` | `4.76` |
| Onset Rate (Hz) | `8.18` | `8.79` | `3.39` | `3.39` |
| F0 Mean / Median (Hz) | `211.40 / 209.97` | `210.26 / 208.76` | `182.04 / 181.74` | `180.49 / 180.69` |
| F0 Std (Hz) | `37.57` | `37.72` | `16.52` | `15.80` |
| F0 Range P5–P95 (st) | `9.73` | `9.71` | `4.82` | `4.64` |

---

## 2. Observations & Trade-Offs

- **Telugu (`exp2_cpu_t6_nfe16_te.wav`):** Pitch contour, duration (`2.261s`), and dynamic range (`6.10 dB` vs `5.97 dB`) are virtually indistinguishable objectively from `nfe=32`.
- **English (`exp2_cpu_t6_nfe16_en.wav`):** Slightly narrower IQR (`1.10 st` vs `1.50 st`) and slightly softer RMS (`-24.77` vs `-24.34 dBFS`).
- **Recommendation:** Human listening review of [exp2_cpu_t6_nfe16_te.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/performance_optimization/outputs/exp2_cpu_t6_nfe16_te.wav) vs [exp0_baseline_cpu_t6_nfe32_te.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/performance_optimization/outputs/exp0_baseline_cpu_t6_nfe32_te.wav) is recommended to confirm zero audible Euler discretization grain at `nfe=16` before any future production consideration.
