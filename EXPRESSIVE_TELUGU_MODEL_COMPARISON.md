# Expressive Telugu R&D — Stage E: Model Comparison & Alternatives

**Hardware Constraint:** Local Intel MacBook Pro, CPU-only, 16 GB RAM (single active model policy).

---

## 1. Candidate Comparison

| Model / System | Telugu Quality | Zero-Shot Voice Cloning | Expressive / Prosody Control | CPU Feasibility (16 GB RAM) | Approx. Size | License / Commercial |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`SPRING_F5` + Vocos (Current)** | Good pronunciation; read-speech prosody | Yes (6–12s ref audio) | None (reference-only; no F0/emotion tags) | **Yes** (~6–10 min/segment on Intel CPU) | ~1.3 GB | MIT / Apache-2.0 (F5-TTS/SPRING) |
| **Indic Parler-TTS (AI4Bharat)** | Strong Telugu naturalness | Limited (speaker descriptions; not true zero-shot IVC) | **High** (text prompt controls pitch, speed, emotion, expressivity) | Heavy on CPU (~2.5–3.5 GB RAM; slow autoregressive decoding) | ~3.5 GB | Apache-2.0 |
| **IndicF5 (AI4Bharat)** | Strong Indic/Telugu pronunciation | Yes (reference prompt) | Reference-conditioned (similar DiT architecture to F5) | Similar to `SPRING_F5` (CPU slow, fits in 16 GB RAM) | ~1.3 GB | MIT / IndicF5 terms |
| **CosyVoice 2 (0.5B)** | Primarily ZH/EN/JA/KO; Telugu not natively covered | Yes | Instruction/instruct2 prosody tags | Moderate on CPU (~2–3 GB) | ~2 GB | Apache-2.0 |
| **XTTS-v2 (Coqui)** | No native Telugu support | Yes | Moderate | Fits in 16 GB RAM | ~1.8 GB | Coqui Public Model License (non-commercial) |
| **ElevenLabs (Cloud API)** | Very natural conversational Telugu | Yes (IVC/PVC) | High (v2/v3 stability, similarity, style) | N/A (Cloud API) | N/A | Paid commercial API (not local/free) |

---

## 2. Architectural Takeaway

- **Within `SPRING_F5` (zero model change):** Same-language Telugu reference conditioning + conversational turn planning is the highest-leverage improvement because `SPRING_F5` has no explicit F0 or emotion conditioning head.
- **Beyond `SPRING_F5` (future Phase 2 R&D):** If natural conversational question/emphasis control beyond reference-copying is required locally, **IndicF5** (for zero-shot Telugu cloning) or **Indic Parler-TTS** (for prompt-driven prosody) are the primary open-weights Indic candidates to benchmark offline—without replacing the frozen Stage 7F production engine until a dedicated evaluation passes.
