# Step 5 — Vercel Frontend Integration: Security Audit

**Project:** Personal Voice Studio  
**Supabase Project:** `<SUPABASE_PROJECT_REF>` (`ap-south-1`)  
**Production URL:** `https://your-studio-app.vercel.app`

---

## 1. Credential & Secret Exposure Check

| Check | Result | Evidence |
| :--- | :---: | :--- |
| Only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` set in Vercel Production | **PASS** | Verified via `vercel env ls`: only those two `Config` variables exist in `Production`. |
| `service_role` / `sb_secret_` never in Vercel, frontend code, `.env*`, or `.next/static` | **PASS** | `rg -n "sb_secret_[A-Za-z0-9]|eyJhbGci" frontend/.next/static` returned 0 matches. |
| Runtime browser guard against secret keys | **PASS** | `getSupabaseConfig()` in [supabaseClient.ts](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/lib/supabaseClient.ts) rejects any key starting with `sb_secret_` or containing `service_role` (verified by unit test). |

---

## 2. Authentication & Route Protection

| Check | Result | Evidence |
| :--- | :---: | :--- |
| Public signup disabled in Supabase Auth | **PASS** | Live `POST /auth/v1/signup` returned HTTP `422`. |
| No signup / register UI in frontend | **PASS** | [login/page.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/app/login/page.tsx) only provides Sign In (`signInWithPassword`) and Password Reset (`resetPasswordForEmail`). |
| Both authorized accounts verified | **PASS** | Live session mint + verify succeeded for `owner@example.com` and `collaborator@example.com` with distinct user IDs. |
| All 8 studio routes protected when unauthenticated | **PASS** | [AppShell.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/components/AppShell.tsx) redirects unauthenticated cloud-mode users to `/login` before rendering child pages. |

---

## 3. Row-Level Security (RLS), RPCs & Private Storage

| Check | Result | Evidence |
| :--- | :---: | :--- |
| Cross-user RLS isolation (`voice_profiles`, `generation_jobs`) | **PASS** | Live query with `collaborator@example.com` JWT for `owner@example.com`'s test profile and job returned `[]` (HTTP `200`). |
| Direct client mutation on `generation_jobs` blocked | **PASS** | Live `PATCH /rest/v1/generation_jobs` with user JWT returned HTTP `403`. |
| Authorized RPC lifecycle (`submit_cloud_job`, `cancel_cloud_job`) | **PASS** | Both RPCs succeeded with user JWT; test job was cancelled cleanly before any Mac worker claim. |
| Private Storage isolation & 45 MiB upload cap | **PASS** | Cross-user `sign` on `voice-references/<uid_a>/...` failed (`>= 400`); owner `sign` succeeded (`200`); `validateCloudAudioFile` enforces `47,185,920` bytes (45 MiB) and `buildOwnerStoragePath` strips `..`, `?`, `#`, and unsafe characters. |
