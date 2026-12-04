# Personal Voice Studio — Local Startup Guide (Backend + Frontend)

This guide runs the complete local Personal Voice Studio stack with zero external cloud services.

## Prerequisites
* Existing Python virtual environment `.venv` (`Python 3.10.22`) with Stage 8 dependencies (`requirements.txt` + `requirements-backend.txt`).
* Node.js (`v26.13.0` / `>=20`) with `frontend/node_modules/` installed.
* Verified local `SPRING_F5` and `Vocos` checkpoints under `src/SPRING_F5/checkpoints/` and local Hugging Face cache.

---

## Step 1 — Start the Stage 8 FastAPI Backend (`http://127.0.0.1:8000`)

Open **Terminal 1**:

```bash
cd "<REPO_ROOT>"
.venv/bin/uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

* Wait ~15–20 seconds for `SPRING_F5 + Vocos` to finish loading onto CPU.
* Verify readiness in the API docs at `http://127.0.0.1:8000/docs` or `GET /api/v1/health`.
* Optional flags:
  * `PVS_LOAD_ENGINE=0`: Starts API in metadata-only mode without loading checkpoints onto CPU (generation endpoints return HTTP `503`).
  * `PVS_DATA_DIR=/path/to/data`: Overrides default `data/` storage location.

---

## Step 2 — Start the Stage 9 Next.js Frontend (`http://127.0.0.1:3000`)

Open **Terminal 2**:

```bash
cd "<REPO_ROOT>/frontend"
npm run dev
```

Or run the production-optimized build:

```bash
cd "<REPO_ROOT>/frontend"
npm run build
npm run start
```

Open your browser to: **`http://127.0.0.1:3000`** (or `http://localhost:3000`).

---

## Verification Commands

* **Frontend TypeScript + Unit Tests + Production Build:**
  ```bash
  cd "<REPO_ROOT>/frontend"
  npm run typecheck
  npm run test
  npm run build
  ```
* **Backend Regression Suite:**
  ```bash
  cd "<REPO_ROOT>"
  .venv/bin/pytest -v backend/tests/
  ```
