# Phase 3 Recommendations

1. **Best Experimental Configuration (`exp2_cpu_t6_nfe16`):**
   - `device="cpu"`, `torch.set_num_threads(6)` (physical cores), `nfe_step=16`, `sway_sampling_coef=-1.0`, `ode_method="euler"`, cached reference tensors.
   - **Speedup:** `2.39x` faster on Telugu (`243.18s -> 101.80s`), `2.68x` faster on English (`273.06s -> 101.96s`), same `3022.4 MB` RAM.
2. **Do Not Use `num_threads=12`:** Causes Hyper-Threading contention (`841.9%` CPU) and slows Telugu synthesis (`+5.1%`).
3. **Production Status:** Frozen Stage 7F (`nfe_step=32`) remains untouched pending Project Owner & Lead Architect listening approval of `exp2_cpu_t6_nfe16`.
4. **Long-Term Speed Path (`RTF < 1.0`):** Achieving real-time `< 30s` for `30s` of speech requires Apple Silicon / CUDA GPU hardware or a non-diffusion / distilled TTS architecture rather than Intel i7-9750H CPU.
