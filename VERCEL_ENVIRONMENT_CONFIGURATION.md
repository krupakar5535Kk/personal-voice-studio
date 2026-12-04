# Vercel Environment Configuration — Personal Voice Studio

**Project:** `personal-voice-studio` (`prj_IddrOLf21QyRfe6OrVxkZOoAsfw4`)  
**Hosting Tier:** Vercel Hobby Free Tier (`₹0/month`)

---

## 1. Environment Variables

| Variable | Local Development (`.env.local`) | Vercel Production (`*.vercel.app`) | Purpose |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | `http://127.0.0.1:8000` (optional fallback on `localhost`/`127.0.0.1`) | **Unset** (intentionally omitted) | Controls the FastAPI backend origin. When unset on a non-local hostname (such as `*.vercel.app`), `isBackendConfigured()` returns `false` and `getApiBaseUrl()` returns `""`, preventing any browser requests to `127.0.0.1:8000` or `localhost:8000`. |

A template file is committed at `frontend/.env.example`:
```env
NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000
```

---

## 2. Vercel Project Build & Runtime Settings

| Setting | Configured Value |
| --- | --- |
| **Framework Preset** | `nextjs` |
| **Install Command** | `npm install` |
| **Build Command** | `npm run build` |
| **Output Directory** | `.next` |
| **Node.js Version** | `22.x` |
| **Region** | `iad1` |
| **Custom Domain** | None (uses free `.vercel.app` subdomain `https://your-studio-app.vercel.app`) |

---

## 3. Excluded Files & Security Hygiene

- Only the 23 Next.js application source/config files under `frontend/` (`package.json`, `next.config.ts`, `tsconfig.json`, `src/**`) were deployed.
- `.env*`, `node_modules/`, `.next/`, `backend/`, `data/`, `src/SPRING_F5/`, `.venv/`, and model checkpoints were excluded.
- Zero secrets, API keys, or `<HOME_DIR>/...` local filesystem paths are included in the deployed bundle or rendered UI.
