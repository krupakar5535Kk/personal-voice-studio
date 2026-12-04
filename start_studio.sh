#!/usr/bin/env bash
# Personal Voice Studio — Single-Command Local Launcher (Backend + Frontend)
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_PID=""
FRONTEND_PID=""

cleanup() {
  echo ""
  echo "Stopping Personal Voice Studio..."
  if [[ -n "$FRONTEND_PID" ]] && kill -0 "$FRONTEND_PID" 2>/dev/null; then
    kill "$FRONTEND_PID" 2>/dev/null || true
    wait "$FRONTEND_PID" 2>/dev/null || true
  fi
  if [[ -n "$BACKEND_PID" ]] && kill -0 "$BACKEND_PID" 2>/dev/null; then
    kill "$BACKEND_PID" 2>/dev/null || true
    wait "$BACKEND_PID" 2>/dev/null || true
  fi
  echo "Personal Voice Studio stopped cleanly."
}

trap cleanup INT TERM EXIT

if [[ ! -x "$ROOT_DIR/.venv/bin/uvicorn" ]]; then
  echo "ERROR: Missing $ROOT_DIR/.venv/bin/uvicorn" >&2
  exit 1
fi

if [[ ! -d "$ROOT_DIR/frontend/node_modules" ]]; then
  echo "ERROR: Missing frontend/node_modules. Run 'cd frontend && npm install' first." >&2
  exit 1
fi

echo "Starting Stage 8 FastAPI Backend on http://127.0.0.1:8000 ..."
echo "(SPRING_F5 + Vocos CPU initialization typically takes ~15-20s)"
cd "$ROOT_DIR"
PVS_LOAD_ENGINE="${PVS_LOAD_ENGINE:-1}" "$ROOT_DIR/.venv/bin/uvicorn" backend.app.main:app --host 127.0.0.1 --port 8000 &
BACKEND_PID=$!

echo "Waiting for http://127.0.0.1:8000/api/v1/health ..."
for _ in $(seq 1 60); do
  if ! kill -0 "$BACKEND_PID" 2>/dev/null; then
    echo "ERROR: Backend exited unexpectedly." >&2
    exit 1
  fi
  if curl -sf "http://127.0.0.1:8000/api/v1/health" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

echo "Starting Stage 9 Next.js Website on http://127.0.0.1:3000 (localhost:3000) ..."
cd "$ROOT_DIR/frontend"
if [[ -f "$ROOT_DIR/frontend/.next/BUILD_ID" && "${PVS_DEV_MODE:-0}" != "1" ]]; then
  "$ROOT_DIR/frontend/node_modules/.bin/next" start --hostname 127.0.0.1 --port 3000 &
else
  "$ROOT_DIR/frontend/node_modules/.bin/next" dev --hostname 127.0.0.1 --port 3000 &
fi
FRONTEND_PID=$!

echo ""
echo "Personal Voice Studio is running locally:"
echo "  Website : http://localhost:3000  (or http://127.0.0.1:3000)"
echo "  Backend : http://127.0.0.1:8000"
echo "  Swagger : http://127.0.0.1:8000/docs"
echo "Press Ctrl+C to shut down both servers cleanly."

wait "$BACKEND_PID" "$FRONTEND_PID"
