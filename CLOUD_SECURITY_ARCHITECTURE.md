# Personal Voice Studio — Cloud Security Architecture

**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Date:** November 28, 2026  

---

## 1. Threat Model & Hard Rules

1. **Private 2-User Access Only:** Only Krupakar and his Brother may access the website, APIs, scripts, voice profiles, and audio outputs. Public sign-up MUST be disabled (`Supabase Auth -> Providers -> Email -> Disable Signups`).
2. **Strict Cross-User Isolation:** Neither user may read, synthesize with, or download the other user's profiles, recordings, projects, scripts, or generated audio unless an explicit sharing grant is added later.
3. **Zero Public Exposure of Mac Port 8000:** FastAPI binds strictly to `127.0.0.1:8000` (no router port forwarding, no `0.0.0.0`, no unauthenticated Quick Tunnels).

---

## 2. Multi-Layer Security Controls

### Layer 1 — Identity & Authentication (Supabase Auth)
* **User Provisioning:** Admin creates exactly 2 users (`Krupakar`, `Brother`) via Supabase Dashboard / Admin API; public registration and anonymous sign-ins remain disabled.
* **Session Tokens:** Short-lived JWT access tokens (`1h`) + refresh tokens managed by `@supabase/ssr` on Vercel (`httpOnly` cookies / secure browser storage).

### Layer 2 — Database Authorization (PostgreSQL Row Level Security)
Enable `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` on every user-data table (`voice_profiles`, `voice_profile_recordings`, `projects`, `scripts`, `generation_jobs`, `generation_segments`, `generated_audio`):
```sql
CREATE POLICY "owner_select" ON voice_profiles
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "owner_insert" ON voice_profiles
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "owner_update" ON voice_profiles
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
```
* **Inference Worker Privilege Separation:** The Intel Mac worker authenticates with a Supabase `service_role` key stored **only in Mac local `.env`** (NEVER committed to Git, NEVER exposed to `NEXT_PUBLIC_*` or Vercel client bundles!). The worker writes results strictly into the owning `job.user_id` path.

### Layer 3 — Audio Storage Security
* **If using Supabase Private Storage:**
  * Bucket `voice-studio-private` set to **Private** (`public = false`).
  * Object keys prefixed by owner UUID: `{user_id}/profiles/{profile_id}/...` and `{user_id}/jobs/{job_id}/...`.
  * Storage RLS policies enforce `(storage.foldername(name))[1] = auth.uid()::text`.
  * Downloads use short-lived (`60–300s`) signed URLs generated only after verifying `auth.uid()`.
* **If using Tailscale Private Tailnet (`tailscale serve`):**
  * Traffic between client browser and Mac is encrypted end-to-end inside WireGuard (`*.ts.net`), inaccessible outside the 2-user tailnet.
  * FastAPI **additionally** validates the Supabase JWT (`Authorization: Bearer <token>`) on every HTTP request and filters SQL queries by `sub` (`user_id`), enforcing defense-in-depth.

### Layer 4 — Secrets & Existing Safeguards
* Preserve all Stage 8 safeguards: safe ID regex (`^[a-zA-Z0-9_-]{1,64}$`), filename sanitization, `resolve_within_base` path traversal block, audio extension whitelist, and `consent_confirmed = True` enforcement.
* Configure strict CORS on FastAPI allowing **only** `https://<exact-project>.vercel.app` (and `http://127.0.0.1:3000` for local dev) — never `allow_origins=["*"]`.
