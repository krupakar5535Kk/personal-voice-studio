# Personal Voice Studio

A private, zero-budget Telugu, English, and mixed-language voice-cloning studio built around **SPRING_F5 + Vocos**, with a **Next.js** web UI (Vercel), **Supabase** authentication/database/private storage, and an outbound-only **Intel Mac CPU inference worker**.

---

## Architecture Overview

Personal Voice Studio supports two execution modes from the same codebase:

1. **Cloud Mode (Production — Zero Budget):**
   - **Frontend (`frontend/`):** Next.js 15 App Router + React 19 + TypeScript deployed on Vercel (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`).
   - **Database, Auth & Private Storage (`supabase/`):** Supabase PostgreSQL with Row-Level Security (RLS), a 2-user auth allowlist trigger, RPC job coordination (`submit_cloud_job`, `claim_next_job`, `reclaim_stale_jobs`, `renew_job_lease`, `complete_cloud_job`, `cancel_cloud_job`), and private storage buckets (`voice-references`, `generated-outputs`) accessed only via short-lived signed URLs.
   - **Outbound-Only Mac Worker (`backend/app/cloud_worker.py`):** Runs continuously on macOS via `LaunchAgent`, authenticates outbound HTTPS calls to Supabase using a secret stored in macOS Keychain (`pvs-supabase-service-role-key`), claims queued jobs safely under single-worker file locks (`cloud_worker.lock`, `pvs_engine.lock`), synthesizes audio on CPU, stitches 24 kHz mono PCM16 WAV / 192 kbps MP3 / SRT exports, and uploads them privately. No inbound ports or public tunnels are exposed.

2. **Local Workspace Mode (`backend/app/main.py` + `frontend/`):**
   - FastAPI + SQLite WAL (`data/database/studio.db`) launched locally via `./start_studio.sh` for offline development and diagnostics.

---

## Technology Stack

- **Inference Engine:** `SPRING_F5` (~330M DiT flow-matching acoustic model) + local `Vocos` 24 kHz mel vocoder (`src/SPRING_F5`, pinned submodule)
- **Runtime:** Python 3.10, PyTorch `2.2.2` (CPU `x86_64`), `torchaudio==2.2.2`, `indic-numtowords`, `soundfile`, `ffmpeg`
- **Backend & Worker:** FastAPI, `httpx`, SQLite (local mode), Supabase PostgREST/RPC/Storage (cloud worker)
- **Frontend:** Next.js `15.3+`, React `19`, TypeScript `5.8`, `@supabase/supabase-js`, `lucide-react`

---

## Production Engine Configuration (`NFE16`)

Current verified production parameters in `backend/app/config.py` (`FrozenEngineConfig`):

| Parameter | Production Value | Notes |
|---|---|---|
| Acoustic Model | `SPRINGLab/SPRING_F5` (`model_170000_ema.safetensors`) | EMA enabled (`use_ema=True`), `NFE32` backup preserved in `experiments/performance_optimization/config_backup_nfe32.py` |
| Vocoder | `charactr/vocos-mel-24khz` | Local offline load (`24,000 Hz`, mono, `PCM_16`) |
| Device / Threads | `cpu` (`6` threads) | Matched to 6 physical cores on Intel Core i7-9750H (`OMP_WAIT_POLICY=PASSIVE`, `ProcessType=Interactive`) |
| `nfe_step` | `16` | Verified ~2.0x–2.7x faster than `32` with preserved voice identity and F0 contours |
| `cfg_strength` | `2.0` | Frozen baseline |
| `sway_sampling_coef` | `-1.0` | Frozen baseline |
| `speed` | `1.0` | Frozen baseline (`text_service.py` pads `<10` char segments to prevent `utils_infer`'s `0.3x` slowdown) |
| `ode_method` | `euler` | Frozen baseline |
| Languages | `en`, `te`, mixed EN+TE | Explicit selection is authoritative; unsupported scripts (e.g., Hindi/Tamil) and uncertain symbol/digit-only prompts are blocked |

---

## Installation & Setup

### Prerequisites
- Python `3.10`
- Node.js `20+` / `npm`
- `ffmpeg` (`brew install ffmpeg`)
- Git submodule + local weights (`src/SPRING_F5/checkpoints/` are gitignored and never committed)

### 1. Clone & Initialize Submodule
```bash
git clone --recurse-submodules <PRIVATE_REPO_URL>
cd "personal voice cloner"
```

### 2. Python Environment & Dependencies
```bash
python3.10 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt -r requirements-backend.txt
```
Place the frozen local model assets (ignored by Git) under `src/SPRING_F5/checkpoints/`:
- `model_170000_ema.safetensors`
- `vocab.txt`
- `vocos-mel-24khz/config.yaml` and `vocos-mel-24khz/pytorch_model.bin`

### 3. Frontend Setup
```bash
cd frontend
cp .env.example .env.local
# Edit frontend/.env.local with local or Supabase public client settings (NEVER add service_role keys)
npm install
cd ..
```

---

## Local Development

Run both local FastAPI (`http://127.0.0.1:8000`) and Next.js (`http://localhost:3000`):
```bash
./start_studio.sh
```

Run automated verification suites before opening pull requests:
```bash
.venv/bin/pytest backend/tests/ -q
cd frontend && npm run typecheck && npm run test && npm run build
```

---

## Production Cloud Worker Setup (macOS)

1. Store the Supabase `service_role` secret safely in macOS Keychain (never in `.env` files or Git):
   ```bash
   security add-generic-password -a "$USER" -s "pvs-supabase-service-role-key" -w "<YOUR_SERVICE_ROLE_KEY>"
   ```
2. Copy the sanitized LaunchAgent template [`deploy/com.pvs.cloud-worker.plist.example`](deploy/com.pvs.cloud-worker.plist.example) to `~/Library/LaunchAgents/com.pvs.cloud-worker.plist`, replace `/PATH/TO/PERSONAL-VOICE-STUDIO` with your repository path, and bootstrap:
   ```bash
   launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.pvs.cloud-worker.plist
   ```
   `ProcessType=Interactive`, `LowPriorityIO=false`, and `OMP_WAIT_POLICY=PASSIVE` prevent macOS `daemon` QoS throttling during synthesis.
3. Optional local worker environment template: copy [`.env.example`](.env.example).

---

## Current Limitations

- **Intel CPU Hardware Ceiling:** On Intel Core i7-9750H (16 GB RAM, CPU-only since PyTorch MPS does not support AMD Radeon Pro 5300M), short single-sentence generations with an 8–12s reference typically take **~72–140s idle** and **~136–183s** under active desktop/browser load. Sub-60s synthesis generally requires GPU acceleration.
- **Reference Audio Alignment (`<= 12s`):** `SPRING_F5` clips reference audio to `<= 12s` and expects the `reference_transcript` to match the spoken audio verbatim. Long (>12.5s) or mismatched references degrade intelligibility and inflate inference duration.
- **Telugu Prosody & Expressive Ceilings:** `SPRING_F5` has no explicit prosody/emphasis control token; phrase-final rising question pitch depends strongly on punctuation and reference style. See [`docs/CURRENT_MODEL_BASELINE.md`](docs/CURRENT_MODEL_BASELINE.md) and [`docs/VOICE_TRAINING_ROADMAP.md`](docs/VOICE_TRAINING_ROADMAP.md).
