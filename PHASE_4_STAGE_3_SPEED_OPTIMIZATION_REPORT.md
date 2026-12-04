# Phase 4 — Stage 3 Speed Optimization Report

**Hardware:** Intel Core i7-9750H @ 2.60 GHz (6 physical / 12 logical cores), 16 GB RAM, PyTorch `2.2.2`.  
**Frozen Production Baseline Preserved:** Stage 7F (`nfe_step=32`, `cfg_strength=2.0`, `sway_sampling_coef=-1.0`, `ode_method="euler"`).

---

## 1. Key Findings

- **Model Reuse:** `cloud_worker.py` already initializes `SPRING_F5` (`5.33s`–`25s` cold) and `Vocos` **once** at worker startup and reuses them across all sequential jobs without reloading checkpoints.
- **Bottleneck:** `99.96%` of warm generation time is inside `ema_model.sample()` (`CFM` + 22-layer `DiT`). `Vocos` decode takes `45–51 ms`.
- **NFE 16 Benchmark (`exp2_cpu_t6_nfe16`):**
  - Telugu: `243.18s -> 101.80s` (**`2.39x` faster**, RTF `107.55 -> 45.02`)
  - English: `273.06s -> 101.96s` (**`2.68x` faster**, RTF `201.52 -> 75.25`)
  - Target `60–120s` for short utterances (~1.4–2.3s audio) is **achieved** at `nfe=16` (`~102s`), whereas `RTF < 1.0` (`60s` of speech in `60s`) is not achievable on Intel i7-9750H CPU.
- **MPS (`AMD Radeon Pro 5300M`):** Failed with `TypeError: Trying to convert ComplexFloat to the MPS backend` (`MelSpec` STFT).
- **Migration Gate:** Frozen Stage 7F (`nfe_step=32`) remains unchanged until Project Owner & Lead Architect complete listening review of [exp2_cpu_t6_nfe16_te.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/performance_optimization/outputs/exp2_cpu_t6_nfe16_te.wav) vs [exp0_baseline_cpu_t6_nfe32_te.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/performance_optimization/outputs/exp0_baseline_cpu_t6_nfe32_te.wav).
