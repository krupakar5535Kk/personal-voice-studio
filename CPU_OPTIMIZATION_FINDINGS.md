# CPU & Accelerator Optimization Findings (Phase 3)

1. **Physical Core Threading (`num_threads=6`) Is Optimal on i7-9750H:**
   - Default PyTorch `num_threads=6` (matching the 6 physical cores) achieved `554.9%` CPU and `243.18s` on Telugu.
   - Raising to `num_threads=12` (logical Hyper-Threads) spiked CPU utilization to `841.9%` and **slowed** Telugu synthesis (`255.57s`, `+5.1%`) due to thread-pool contention and cache thrashing.
2. **Reducing ODE Steps (`nfe_step=16` vs `32`) Delivers 2.39x–2.68x Real Speedup:**
   - Halving `nfe_step` from `32` to `16` reduced DiT forward passes from `64` to `32`, cutting Telugu generation from `243.18s` to **`101.80s`** (`2.39x` faster) and English from `273.06s` to **`101.96s`** (`2.68x` faster) with identical `3022.4 MB` peak RAM.
3. **PyTorch MPS (AMD Radeon Pro 5300M 4 GB) Is Blocked Without Modifying `SPRING_F5`:**
   - Although `torch.backends.mps.is_available()` is `True`, PyTorch `2.2.2` MPS raises `TypeError: Trying to convert ComplexFloat to the MPS backend but it does not have support for that dtype.` during `MelSpec` STFT (`aten::_fft_r2c`).
4. **Aspirational Real-Time Targets (`30s in <30s`, `60s in <60s`):**
   - `RTF < 1.0` is **not achievable** on Intel Core i7-9750H CPU with `SPRING_F5` (`45x` RTF at `nfe=16` means `30s` of Telugu speech requires ~`22.5 minutes` on CPU).
