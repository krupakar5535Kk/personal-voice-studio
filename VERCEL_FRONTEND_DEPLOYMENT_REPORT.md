# Vercel Frontend Deployment Report — Personal Voice Studio

**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Project Owner:** Krupakar (`owner@example.com` / `<OWNER_HANDLE>-1836`)  
**Deployment Date:** 2026-11-28  
**Deployment Scope:** Frontend-only (Next.js + TypeScript App Router) on Vercel Hobby free tier (`₹0/month`).

---

## 1. Deployment Summary

| Field | Value |
| --- | --- |
| **Deployment Method** | Authenticated `vercel-plugin_vercel` MCP (`create_project`, `create_deployment`, `get_deployment`, `list_deployment_events`) |
| **Vercel Team** | `<OWNER_HANDLE>-1836's projects` (`team_Kn5EHYauBllQ7Ts2ctEDZ6o2`) |
| **Billing Plan** | `hobby` (₹0/month) |
| **Project ID** | `prj_IddrOLf21QyRfe6OrVxkZOoAsfw4` |
| **Project Name** | `personal-voice-studio` |
| **Deployment ID** | `dpl_8xbiKbDzBi3U5woRNsF4A2SxHo1u` |
| **Build ID** | `bld_jgit76kdz` |
| **Deployment State** | `READY` (Target: `production`, Region: `iad1`) |
| **Primary Production URL** | `https://your-studio-app.vercel.app` |
| **Team Alias URL** | `https://personal-voice-studio-<OWNER_HANDLE>-1836s-projects.vercel.app` |
| **Immutable Deployment URL** | `https://personal-voice-studio-lsd4oxlsc-<OWNER_HANDLE>-1836s-projects.vercel.app` |
| **Node.js Version** | `22.x` |
| **Framework** | Next.js (`15.3.2`) |

---

## 2. Pre-Deployment & Production Safety Changes

To ensure the production site on `*.vercel.app` never attempts requests to `http://127.0.0.1:8000` or `http://localhost:8000` while preserving local development behavior (`http://localhost:3000` / `http://127.0.0.1:3000`):

- **`frontend/src/lib/connection.ts`**: Added `"pending_cloud_backend"` to `BackendConnectionState`.
- **`frontend/src/lib/api.ts`**: Added `isLocalhostUrl()`, `isLocalBrowserHost()`, and `isBackendConfigured()`. Updated `getApiBaseUrl()` and `requestJson()` so non-local browser hosts without a non-local `NEXT_PUBLIC_API_BASE_URL` return `""` and throw a clean HTTP 503 `ApiError` instead of calling `127.0.0.1:8000` or `localhost:8000`.
- **`frontend/src/context/StudioContext.tsx`**: When `!isBackendConfigured()`, `refreshSystemStatus()` sets `connectionState = "pending_cloud_backend"` cleanly and skips polling.
- **`frontend/src/components/AppShell.tsx`**, **`frontend/src/app/settings/page.tsx`**, **`frontend/src/app/generate/page.tsx`**: Added explicit `"Backend Integration Pending"` status badges and informational notices explaining that `SPRING_F5 + Vocos` runs locally on the Project Owner's Intel Mac and is not exposed publicly.
- **`.gitignore`**, **`frontend/.gitignore`**, **`frontend/.env.example`**: Added ignore rules for `.env*`, `node_modules/`, `.next/`, `data/`, and checkpoints; documented `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000` in `.env.example`.

---

## 3. Local Pre-Deployment & Remote Build Verification

- **Local Typecheck (`npm run typecheck`)**: Passed (exit code `0`).
- **Local Unit Tests (`npm run test`)**: `6 passed, 0 failed`.
- **Local Production Build (`npm run build`)**: Passed (exit code `0`), `11/11` static routes compiled (`/`, `/_not-found`, `/exports`, `/generate`, `/history`, `/profiles`, `/projects`, `/scripts`, `/settings`).
- **Remote Vercel Build (`dpl_8xbiKbDzBi3U5woRNsF4A2SxHo1u`, `bld_jgit76kdz`)**: Completed and reached `READY` (`~51.6s` build duration, build cache uploaded cleanly).

---

## 4. Preservation & Scope Confirmation

- `backend/` (FastAPI + SQLite), `data/`, `src/SPRING_F5` (`git -C src/SPRING_F5 status -s` shows only `?? checkpoints/`), Vocos, Stage 7F frozen parameters, `.venv/`, and local recordings/audio were **not** modified or uploaded.
- Mac port `8000` was **not** exposed publicly.
- Supabase Auth / PostgreSQL migration was **not** started in this step.
- No test voice profiles or synthesis jobs were created on the deployed site.

---

## 5. Current Limitations

- **No Cloud Backend Yet:** The Vercel deployment hosts the Next.js frontend only. Data loading, voice profile creation, script persistence, speech synthesis, and audio exports remain unavailable on `*.vercel.app` until Supabase Auth/PostgreSQL and private Intel Mac worker integration are implemented in the next phase.
