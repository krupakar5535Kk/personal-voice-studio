# Security Policy & Operational Guardrails

Personal Voice Studio handles private voice recordings, synthesized personal speech, and authenticated Supabase infrastructure for an allowlisted two-user workspace. Strict security hygiene is mandatory.

---

## 1. Secret Management

- **Browser / Frontend (`frontend/.env.local`):**
  - Only `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and optional `NEXT_PUBLIC_API_BASE_URL` may be present.
  - `frontend/src/lib/supabaseClient.ts` explicitly rejects any publishable key containing `sb_secret_` or `service_role`.
  - Never create or deploy `SUPABASE_SERVICE_ROLE_KEY` in Vercel or client bundles.
- **Mac Outbound Worker (`backend/app/services/supabase_client.py`):**
  - The Supabase `service_role` credential is retrieved dynamically at runtime from **macOS Keychain** under service name `pvs-supabase-service-role-key` (`security find-generic-password`).
  - Never export Keychain secrets to disk, logs, `.env` files, or terminal outputs.
  - `validate_project_url()` pins outbound worker requests strictly to the expected HTTPS Supabase host (`EXPECTED_PROJECT_REF`), blocking arbitrary URL redirection.

---

## 2. Authentication, RLS & Private Storage

- **Two-User Allowlist (`supabase/migrations/202611280002_rls_and_storage_policies.sql`):**
  - Database trigger `enforce_allowed_users` blocks unauthorized sign-ups on `auth.users`.
- **Row-Level Security (RLS):**
  - Enabled across all studio tables (`voice_profiles`, `voice_profile_recordings`, `projects`, `scripts`, `generation_jobs`, `generation_segments`, `generated_audio`, `worker_heartbeats`, `app_settings`).
  - Anonymous (`anon`) schema/table/function access is revoked.
- **Private Storage & Path Hardening:**
  - `voice-references` and `generated-outputs` buckets are private and accessed only via short-lived signed URLs (`120s` TTL).
  - Both frontend (`buildOwnerStoragePath`) and worker (`validate_owner_storage_path`, plus migrations `0006`–`0008`) validate owner-scoped paths (`<owner_id>/...`), rejecting traversal (`..`), percent-encoded sequences, or cross-bucket/cross-owner access.

---

## 3. Private Audio, Weights & Logs Policy

The following must **never** be committed to Git:

- Private reference recordings (`data/`, `inputs/`, `*.wav`, `*.mp3`, `*.m4a`, `*.flac`, `*.ogg`, `*.mp4`)
- Generated user audio and subtitles (`outputs/`, `data/generated_audio/`, `data/exports/`, `*.srt`)
- Local SQLite databases (`studio.db*`, `*.sqlite*`)
- Model weights and checkpoints (`src/SPRING_F5/checkpoints/`, `*.pt`, `*.pth`, `*.safetensors`, `*.bin`, `*.ckpt`)
- Environment files (`.env`, `.env.local`, `.env.*` except `*.example` placeholders)
- Linked CLI artifacts (`supabase/.temp/`, `**/.vercel/`, logs, virtualenvs, `node_modules`)

---

## 4. Reporting or Remediating an Exposed Credential

If a credential or private recording is ever accidentally staged or pushed:
1. Rotate the Supabase `service_role` or publishable key immediately in the Supabase dashboard and update macOS Keychain / Vercel environment variables.
2. Do not push compromised commit history; rewrite/clean history safely before re-uploading or archive and re-seed a clean repository after key rotation.
