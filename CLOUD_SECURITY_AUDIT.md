# Cloud Security Audit — Personal Voice Studio

**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Scope:** Two-user private deployment (Krupakar & Brother), public registration disabled, Mac FastAPI port unexposed.

---

## 1. Security Boundaries

1. **Public Internet Boundary:**
   - **Vercel (`https://your-studio-app.vercel.app`)**: Serves static/client Next.js bundle only. Contains **only** `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (safe public client keys). **Never** holds `SUPABASE_SERVICE_ROLE_KEY`, Mac IP/port, or model weights.
   - **Intel Mac**: Zero inbound ports. Firewall/NAT blocks all unsolicited inbound traffic. FastAPI (`127.0.0.1:8000`) remains loopback-only.

2. **Authentication Boundary (Supabase Auth — 2 Users Only):**
   - **Public Signup Disabled:** In Supabase Auth settings, set **"Enable signups" = OFF** (`disable_signup = true`).
   - **Invite-Only / Pre-Provisioned Accounts:** Create exactly two accounts via Supabase Dashboard / Admin API (`krupakar` and `brother`), with email verification enabled and strong unique passwords (+ optional TOTP MFA).
   - **Optional Allowlist Trigger (Defense-in-Depth):** Add a PostgreSQL trigger/check on `auth.users` or `app_users` rejecting any email not in the 2-email allowlist, even if signup were accidentally toggled on.

3. **Database Authorization Boundary (PostgreSQL Row-Level Security):**
   - **Verified Gap in Current SQLite Schema:** `001_initial.sql` has no `owner_id` column on `voice_profiles`, `voice_profile_recordings`, `projects`, `scripts`, `generation_jobs`, `generation_segments`, or `generated_audio`.
   - **Mandatory Migration Addition:** Every user-owned table MUST include `owner_id UUID NOT NULL REFERENCES auth.users(id)` (or derive ownership via FK to parent `owner_id`) and `ENABLE ROW LEVEL SECURITY`.
   - **RLS Policies:**
     - Authenticated users (`authenticated` role) can `SELECT`, `INSERT`, `UPDATE`, `DELETE` **only** rows where `owner_id = auth.uid()`.
     - **Consent & Immutability Guards:** `voice_profiles` preserves `consent_confirmed = true` and `consent_confirmed_at` on creation; `scripts.original_text` should be protected from silent `UPDATE` by an RLS/trigger policy or app-layer constraint.
     - **Worker Heartbeat Read-Only:** `worker_heartbeats` allows `SELECT` for `authenticated` users, `INSERT/UPDATE` only for `service_role`.

4. **Storage Authorization Boundary (Private Buckets Only):**
   - Both `voice-references` and `generated-outputs` buckets MUST be **Private** (`public = false`).
   - Path convention: `<owner_id>/<resource_id>/<filename>`.
   - Storage RLS policy: `bucket_id IN ('voice-references', 'generated-outputs') AND (storage.foldername(name))[1] = auth.uid()::text`.
   - Frontend accesses audio exclusively via short-lived **Signed URLs** (e.g., `60–300s` TTL) generated for the authenticated owner.

5. **Mac Worker Credential Boundary:**
   - **Recommended:** Store `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the **macOS Keychain** (or a `chmod 600` `.env.worker` file readable only by the Mac user account, never committed to git).
   - **Why `service_role` on the Mac:** The Mac worker must claim jobs across both Krupakar's and his brother's queues and upload outputs to their respective `<owner_id>/...` storage paths without storing user passwords on the Mac.
   - **Least-Privilege Alternative (Optional Phase 2 hardening):** Issue a dedicated PostgreSQL worker role / custom JWT with `role = 'mac_worker'` restricted to `claim_next_job`, progress updates, and storage object writes.

---

## 2. Threat & Risk Assessment

| Threat | Current Risk (Pre-Cloud) | Mitigation in Target Architecture |
| --- | --- | --- |
| **Unauthorized public access / registration** | N/A (local-only) | Disable public signups in Supabase Auth + 2-email allowlist + RLS on all tables. |
| **Cross-user voice profile theft** (Brother accessing Krupakar's voice or vice versa) | High if `owner_id` omitted | Strict `owner_id = auth.uid()` RLS on `voice_profiles`, `voice_profile_recordings`, `generation_jobs`, and Storage paths `<owner_id>/...`. |
| **Mac home IP / port 8000 exposure** | Critical if port-forwarded | **Eliminated:** Outbound-only HTTPS polling from Mac; port `8000` stays `127.0.0.1`. |
| **Service Role Key leakage** | Critical if placed in Vercel `NEXT_PUBLIC_*` | Never placed in Vercel or frontend; stored only in Mac Keychain / `chmod 600` worker config. |
| **Duplicate or hijacked job execution** | Low (single local thread) | PostgreSQL `FOR UPDATE SKIP LOCKED` + lease expiration + Mac `flock` lockfile. |
| **Unconsented voice cloning** | Mitigated locally | Preserve mandatory `consent_confirmed` + timestamp check on `voice_profiles` and RLS ownership. |

---

## 3. Security Checklist Before Go-Live

- [ ] Supabase Auth `Enable signups` = **OFF**.
- [ ] `ENABLE ROW LEVEL SECURITY` verified on **all** public schema tables (no unrestricted `anon` access).
- [ ] Both storage buckets (`voice-references`, `generated-outputs`) confirmed `public = false`.
- [ ] `SUPABASE_SERVICE_ROLE_KEY` absent from `.env.example`, `frontend/`, and Vercel project environment variables.
- [ ] `.gitignore` excludes all `.env*` and worker credential files.
