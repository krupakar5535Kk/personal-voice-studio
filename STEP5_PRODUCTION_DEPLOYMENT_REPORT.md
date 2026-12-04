# Step 5 — Vercel Frontend Integration: Production Deployment Report

**Project:** Personal Voice Studio  
**Vercel Project:** `<OWNER_HANDLE>-1836s-projects/personal-voice-studio`  
**Production URL:** `https://your-studio-app.vercel.app`  
**Deployment Alias Target:** `https://personal-voice-studio-ow7de71ym-<OWNER_HANDLE>-1836s-projects.vercel.app`  
**Supabase Project:** `<SUPABASE_PROJECT_REF>` (`ap-south-1`)

---

## 1. Vercel Environment Variables Configured

Verified via `npx vercel env ls`:

| Variable | Environment | Type | Purpose |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Production | Config | Public Supabase project URL (`https://your-project-ref.supabase.co`). |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Production | Config | Public client publishable key (`sb_publishable_...`). |

No `service_role` or `sb_secret_` key is configured in Vercel or exposed in the frontend bundle.

---

## 2. Production Build & Live Browser Verification

- **Deployment:** `npx vercel --prod --yes` completed in 2m and aliased `https://your-studio-app.vercel.app`.
- **Live Browser Verification** (verified on `https://your-studio-app.vercel.app` via browser subagent):
  - **Root Route Protection (`/` at 1440×900):** Unauthenticated access redirects cleanly to `/login`.
  - **Login Page (`/login` at 1440×900):** Displays email/password sign-in and password-reset request toggle; zero public signup or registration controls.
  - **Password Reset Page (`/reset-password`):** Loaded with HTTP 200 and rendered cleanly.
  - **Mobile Viewport (`/login` at 390×844):** Zero horizontal overflow (`body`/`main` width 390px, all 34 checked child elements within `[0, 390]`).
  - **Console & Network:** 0 console errors; 0 requests to `127.0.0.1:8000` or `localhost:8000`.

---

## 3. Supabase Auth URL Configuration Note

Confirm in Supabase Dashboard (**Authentication → URL Configuration** for `<SUPABASE_PROJECT_REF>`) that:
- **Site URL** is set to `https://your-studio-app.vercel.app`
- **Redirect URLs** includes `https://your-studio-app.vercel.app/**`

*(This setting is used by Supabase email password-reset links to redirect back to `/reset-password`.)*
