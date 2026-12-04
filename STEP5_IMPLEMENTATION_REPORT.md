# Step 5 — Vercel Frontend Integration: Implementation Report

**Project:** Personal Voice Studio  
**Supabase Project:** `<SUPABASE_PROJECT_REF>` (`ap-south-1`)  
**Production URL:** `https://your-studio-app.vercel.app`  
**Vercel Project:** `<OWNER_HANDLE>-1836s-projects/personal-voice-studio`

---

## 1. Architecture Summary

The Next.js App Router frontend (`frontend/`) now supports **dual-mode operation**:
- **Cloud Mode (Vercel Production):** Activated when `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are configured. Uses Supabase Auth (`signInWithPassword`, persistent session, password reset), RLS-scoped PostgREST queries, PostgreSQL RPCs (`submit_cloud_job`, `cancel_cloud_job`, `retry_cloud_job`), private Storage (`voice-references`, `generated-outputs` via short-lived signed URLs), and `worker_heartbeats` polling.
- **Local Mode (`localhost` / `127.0.0.1`):** Preserved intact when cloud env vars are unset (or when explicit `baseUrl` is passed), communicating directly with local FastAPI (`http://127.0.0.1:8000`).

---

## 2. Files Added & Modified

| File | Purpose |
| :--- | :--- |
| [frontend/package.json](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/package.json) | Added `@supabase/supabase-js` dependency. |
| [frontend/.env.example](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/.env.example) | Documented `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (public client values only). |
| [frontend/src/lib/supabaseClient.ts](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/lib/supabaseClient.ts) | Singleton Supabase browser client with `isCloudMode()` and runtime guard rejecting `sb_secret_` / `service_role` keys. |
| [frontend/src/lib/chunker.ts](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/lib/chunker.ts) | Client-side paragraph/sentence-aware text chunker (`300..2000` chars) and deterministic cleanup matching backend rules. |
| [frontend/src/lib/supabaseCloud.ts](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/lib/supabaseCloud.ts) | Full cloud adapter for profiles, 45 MiB reference uploads, projects, scripts, `submit_cloud_job` / `cancel_cloud_job` / `retry_cloud_job`, `worker_heartbeats`, and 300s signed URLs. |
| [frontend/src/lib/api.ts](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/lib/api.ts) | Dual-mode delegation to `supabaseCloud.ts` when `isCloudMode()` is true and no explicit local `baseUrl` is passed. |
| [frontend/src/lib/connection.ts](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/lib/connection.ts) | Mapped cloud worker `offline` status cleanly to `offline`. |
| [frontend/src/types/api.ts](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/types/api.ts) | Added optional cloud storage path/size fields on `GeneratedAudioOut` and `claimed` / `processing` job status variants. |
| [frontend/src/context/StudioContext.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/context/StudioContext.tsx) | Added Supabase Auth session state, `signIn`, `signOut`, `requestPasswordReset`, `updatePassword`, and authenticated worker-heartbeat polling. |
| [frontend/src/components/AppShell.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/components/AppShell.tsx) | Protected all 8 studio routes in cloud mode (redirect unauthenticated to `/login`), added signed-in user badge + Sign Out button, and bypassed shell chrome on `/login` and `/reset-password`. |
| [frontend/src/components/StatusBadge.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/components/StatusBadge.tsx) | Added `claimed` status badge styling. |
| [frontend/src/components/ExportButtons.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/components/ExportButtons.tsx) | Handled cloud `storage_wav_path == null` (WAV > 45 MiB archived on Mac) gracefully while preserving MP3/SRT downloads. |
| [frontend/src/app/login/page.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/app/login/page.tsx) | Private email + password login and password-reset request page (no public signup). |
| [frontend/src/app/reset-password/page.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/app/reset-password/page.tsx) | Password recovery completion page for Supabase reset links. |
| [frontend/src/app/page.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/app/page.tsx) | Updated master playback to resolve signed URLs in cloud mode. |
| [frontend/src/app/exports/page.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/app/exports/page.tsx) | Updated master playback to resolve signed URLs and hid local-only per-segment playback in cloud mode. |
| [frontend/src/app/history/page.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/app/history/page.tsx) | Hid local-only per-segment play/regenerate controls in cloud mode. |
| [frontend/src/app/generate/page.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/app/generate/page.tsx) | Added `CloudAwareMasterPlayer` for signed master playback and hid local-only per-segment play/regenerate controls in cloud mode. |
| [frontend/src/app/settings/page.tsx](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/app/settings/page.tsx) | Updated backend diagnostics table to display Supabase Cloud mode and authenticated user email cleanly. |
| [frontend/src/lib/__tests__/cloud.test.ts](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/frontend/src/lib/__tests__/cloud.test.ts) | Added unit tests for chunking, cleanup, secret-key rejection, 45 MiB file validation, storage path sanitization, and offline worker state. |
