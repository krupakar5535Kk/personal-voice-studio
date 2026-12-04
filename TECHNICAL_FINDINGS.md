# Technical Findings — `SPRING_F5` Supported Expressive Controls

**Inspected Modules:** `src/SPRING_F5/f5_tts/infer/utils_infer.py`, `src/SPRING_F5/f5_tts/model/cfm.py`, `src/SPRING_F5/f5_tts/model/utils.py`, `src/SPRING_F5/checkpoints/vocab.txt`.

---

## 1. Genuinely Supported Controls & Trade-offs

| Control / Technique | What It Changes | Why It May Improve Speech | Genuinely Supported by `SPRING_F5`? | Quality / Stability Trade-offs |
| :--- | :--- | :--- | :---: | :--- |
| **Same-Language Reference Conditioning** (`ref_audio` + `ref_text`) | Supplies matching-language speaker audio (`telugu_ref_7e.wav` for TE; `english_ref_7e.wav` for EN). | Eliminates cross-lingual character-density distortion and imports native Telugu cadence & pitch range. | **Yes** (core in-context prompt) | Requires a clean, expressive same-language reference clip per speaker (6–12s). |
| **Conversational Turn Segmentation + Edge-Silence Trimming** | Splits turns (question vs reply), trims excess diffusion tail silence (`top_db=36`, keeping `45 ms` pad), and inserts `220 ms` turn pause + `12 ms` edge fades. | Prevents `821 ms` double-silence gaps caused by combining model-generated end silence with fixed `320 ms` padding; tighter Q&A rhythm. | **Yes** (external audio/turn orchestration) | Over-trimming (`< 30 ms` pad) can clip soft final consonants; kept `45 ms` pad + `12 ms` fade. |
| **Per-Turn `speed` Adjustment** (`1.03` question, `0.97` reply) | Scales predicted mel duration (`ref_audio_len / ref_text_len * gen_text_len / speed`). | Slightly brisker question delivery and grounded reply cadence; avoids `<10`-char `local_speed=0.3` trap (`utils_infer.py:501`). | **Yes** (`utils_infer.py:500–515`) | Extreme `speed` (`<0.85` or `>1.15`) degrades articulation. |
| **Classifier-Free Guidance (`cfg_strength`)** (`1.75` vs `2.0` vs `2.15`) | Scales text-and-reference conditioning vs unconditional prior in `CFM.sample()`. | `2.15` sharpens Telugu consonant clarity and reference prosody adherence; `1.75` relaxes conditioning for freer prosody. | **Yes** (`cfm.py`) | Too low (`<1.5`) blurs pronunciation/speaker similarity; too high (`>2.5`) sounds over-constrained or metallic. |
| **Sway Sampling (`sway_sampling_coef`)** (`-1.0` vs `-0.5`) | Warps ODE integration timesteps `t = t + c * (cos(pi/2 * t) - 1 + t)` (`cfm.py:218`). | `-1.0` concentrates steps near `t=0` (structure/prosody); `-0.5` distributes more steps toward fine acoustic detail. | **Yes** (`cfm.py:217–218`) | Changing `sway_sampling_coef` can shift phrasing and timbre subtly; needs listening comparison. |
| **Deterministic Seed (`seed_everything(42)`)** | Fixes initial Gaussian noise `y0` (`cfm.py:200–202`). | Enables fair A/B comparison of single-parameter changes without random noise variance. | **Yes** (`cfm.py:200`) | Used for R&D benchmarking only. |
| **Telugu Punctuation Normalization** | Maps `—`, `–`, `…`, `।` to `,`/`.` and strips OOV chars. | Prevents unknown characters from collapsing to space (`idx 0` in `vocab.txt`). | **Yes** (`utils.py:150`) | Cannot add pitch/stress beyond `,`, `?`, `!`, `.`. |

---

## 2. Unsupported Controls (Not Fabricated)

`SPRING_F5` does **not** support emotion tags, SSML prosody tags, explicit F0/pitch curves, word-level stress markers, or cross-chunk acoustic memory.
