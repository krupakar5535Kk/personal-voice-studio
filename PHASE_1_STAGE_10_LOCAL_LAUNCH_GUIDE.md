# Personal Voice Studio — Local Launch Guide

**Frontend URL:** `http://localhost:3000` (or `http://127.0.0.1:3000`)  
**Backend API:** `http://127.0.0.1:8000`  
**Swagger API Docs:** `http://127.0.0.1:8000/docs`  

All speech synthesis, database storage, and audio exports run **100% locally** on `127.0.0.1` without cloud services or paid APIs.

---

## Option 1 — Single-Command Launcher (Recommended)

From the workspace root:

```bash
cd "<REPO_ROOT>"
./start_studio.sh
```

What `./start_studio.sh` does:
1. Starts the Stage 8 FastAPI backend on `http://127.0.0.1:8000`.
2. Waits for `GET /api/v1/health` (responds immediately while `SPRING_F5 + Vocos` loads in the background on CPU over `~12–17s`).
3. Starts the Stage 9 Next.js frontend on `http://127.0.0.1:3000` (`next start` when built, or `next dev` if `PVS_DEV_MODE=1`).
4. **Shutdown:** Press **`Ctrl+C`** once in the terminal to stop both servers cleanly.

---

## Option 2 — Manual Two-Terminal Startup

**Terminal 1 (Backend):**
```bash
cd "<REPO_ROOT>"
.venv/bin/uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

**Terminal 2 (Frontend):**
```bash
cd "<REPO_ROOT>/frontend"
npm run start
```
*(Use `npm run dev` during active UI development.)*

---

## Environment Variables

* `PVS_LOAD_ENGINE=1` (default): Loads `SPRING_F5 + Vocos` onto CPU on startup. Set `PVS_LOAD_ENGINE=0` for metadata-only startup (generation returns HTTP `503`).
* `PVS_DATA_DIR`: Overrides default `data/` storage directory.
* `PVS_DEV_MODE=1`: Forces `./start_studio.sh` to run `next dev` instead of `next start`.
* `NEXT_PUBLIC_API_BASE_URL`: Frontend API origin (defaults to `http://127.0.0.1:8000`).

---

## Troubleshooting

1. **Header shows `"Backend Online · Model Loading (CPU)"`:** Normal during the first `~12–17` seconds after starting Uvicorn while `SPRING_F5 + Vocos` loads onto CPU. The UI refreshes automatically every `2` seconds until `"CPU Engine Ready (Stage 7F)"` appears.
2. **Header shows `"Backend Disconnected"`:** FastAPI is not running on `127.0.0.1:8000`. Run `./start_studio.sh` or `.venv/bin/uvicorn backend.app.main:app --host 127.0.0.1 --port 8000`; the browser recovers automatically within `2` seconds.
3. **Port already in use (`Address already in use`):** Check active listeners with `lsof -i :8000 -i :3000` and terminate stale processes before relaunching.
4. **CPU generation speed:** Each section takes ~4–5.5 minutes on Intel Mac CPU under frozen Stage 7F settings (`CFG=2.0, NFE=32`). Do not refresh-spam or kill Uvicorn; progress is persisted in SQLite (`data/database/studio.db`).
