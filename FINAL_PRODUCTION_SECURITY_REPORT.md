# Final Production Security Report — Personal Voice Studio

**Production URL:** `https://your-studio-app.vercel.app`  
**Supabase Project:** `<SUPABASE_PROJECT_REF>` (`ap-south-1`)  
**Date:** 2026-11-29

---

## 1. Security Verification Matrix

| Control | Result | Verified Evidence |
| :--- | :---: | :--- |
| No `service_role` in Vercel env vars | **PASS** | `vercel env ls` lists only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`Config`, `Production`). |
| No `service_role` in browser JS bundle | **PASS** | `rg -n "sb_secret_[A-Za-z0-9]|eyJhbGci" frontend/.next/static` returned 0 matches. |
| No `service_role` in worker logs | **PASS** | `rg -n "sb_secret_|eyJhbGci|Bearer "` on `data/logs/cloud_worker*.log` returned 0 matches. |
| No `localhost` / `127.0.0.1` calls in production | **PASS** | Browser E2E recorded 0 requests to `localhost` or `127.0.0.1`. |
| No public Mac backend endpoint exposed | **PASS** | Mac worker communicates outbound HTTPS only; FastAPI port 8000 is not exposed publicly. |
| Public signup disabled | **PASS** | `enable_signup = false` in Supabase Auth; live `POST /auth/v1/signup` returned HTTP `422`; `/login` has no signup UI. |
| Unauthenticated storage access blocked | **PASS** | Direct `GET /storage/v1/object/generated-outputs/.../job_807de47a62b9.mp3` without user JWT returned HTTP `400`. |
| Cross-user storage isolation (`collaborator@example.com` vs `owner@example.com`) | **PASS** | `POST /storage/v1/object/sign/generated-outputs/.../job_807de47a62b9.mp3` with `collaborator@example.com` JWT returned HTTP `400`. |
| Cross-user RLS isolation on `generation_jobs` | **PASS** | `GET /rest/v1/generation_jobs?id=eq.job_807de47a62b9` with `collaborator@example.com` JWT returned `[]` (HTTP `200`). |
| Owner signed URL access (`owner@example.com`) | **PASS** | `POST /storage/v1/object/sign/generated-outputs/.../job_807de47a62b9.mp3` with `owner@example.com` JWT returned HTTP `200`. |
| Global single-worker & shared engine lock | **PASS** | Second `cloud_worker --once` exited with code `2`; `lsof` confirmed `PID 34667` holds `cloud_worker.lock` and `pvs_engine.lock`. |
