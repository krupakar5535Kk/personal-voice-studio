# Personal Voice Studio — Cloud Deployment Execution Plan

**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Date:** November 28, 2026  
**Status:** Audit Plan Ready for Lead Architect Review (No steps executed yet)

---

## Pre-Execution Decision Gate
1. **Storage / Connectivity Choice:**
   * **Path A (Outbound-Only Mac Worker + Supabase Storage):** Zero VPN client for Brother; requires keeping single stored audio objects `<= 50 MB` (`MP3` masters + per-segment `WAV`s) and total archive `<= 1 GB`.
   * **Path B (Tailscale `tailscale serve` + Mac SSD Storage):** Unlimited WAV sizes (`>50 MB` 30-min masters) & zero `1 GB` cloud storage cap; requires Brother to install free Tailscale client on his device.
2. **Brother Voice Confirmation:** Obtain Brother's exact transcript and explicit consent for `inputs/reference/brother_original.ogg` before creating his profile.

---

## Phased Implementation Sequence (After Approval)

### Phase C1 — Supabase Project & PostgreSQL Schema + RLS
1. Create free Supabase project; **disable public sign-ups**; invite/create Krupakar and Brother accounts.
2. Author `002_postgres_rls.sql` adding `user_id` columns and RLS policies to all 9 tables; configure private bucket `voice-studio-private` with folder-level RLS (if Path A).
3. **Verify:** Run automated RLS isolation test proving Krupakar JWT cannot read/write Brother rows or storage objects.

### Phase C2 — Backend Auth, PostgreSQL Adapter & Worker Queue
1. Add Supabase JWT verification dependency to FastAPI (`Authorization: Bearer <token>` -> `current_user_id`), scoping all queries/mutations to `current_user_id`.
2. Migrate `Database` layer (`backend/app/db/`) to PostgreSQL (`psycopg` v3) while keeping `queue_position` query (`ORDER BY created_at ASC WHERE status IN ('queued','running')`) and single serial `SPRING_F5 + Vocos` CPU worker (`1` model copy).
3. Update `worker.py` to claim `queued` jobs from PostgreSQL (`FOR UPDATE SKIP LOCKED` / poll loop) and handle `pending_validation` audio conversion via `ffmpeg`.
4. **Verify:** Run existing Stage 8/10 backend test suite adapted to PostgreSQL + multi-user isolation tests (`100%` pass).

### Phase C3 — One-Time Data Migration (Local SQLite $\to$ Supabase)
1. Run idempotent migration script importing Krupakar's existing `vp_7b986bdd8d5840f7`, `prj_9ff8406922a64531`, 3 scripts, and 3 completed jobs under Krupakar's `auth.users.id`.
2. Verify row counts, SHA256 hashes, and foreign keys match `data/database/studio.db`.

### Phase C4 — Next.js Frontend Auth & Vercel Deployment
1. Add `@supabase/ssr` + `/login` route and middleware protecting all 8 studio pages.
2. Attach Supabase JWT to `frontend/src/lib/api.ts`, display queue position for pending jobs, and handle `7-day` Supabase pause / Mac worker offline states gracefully (`"Inference Worker Offline (Mac asleep)"` vs `"Backend Ready"`).
3. Deploy `frontend/` to Vercel Hobby (`*.vercel.app`) with `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `NEXT_PUBLIC_API_BASE_URL` (if Path B).

### Phase C5 — Mac Worker Service & End-to-End Acceptance
1. Configure local Mac worker launcher (`start_mac_worker.sh` + optional `launchd` plist) and `tailscale serve --bg 8000` (if Path B).
2. Run full 2-user acceptance test from remote browser (`*.vercel.app`): Krupakar & Brother login isolation, EN/TE generation, multi-job queuing, retry/regen, and audio export.

---

## Key Migration Risks & Mitigations

| Risk | Severity | Mitigation |
|---|---|---|
| Supabase Free pauses DB after 7 days inactivity | **Medium** | Document manual dashboard unpause in ops guide (or lightweight weekly health ping when active). |
| Supabase Free `50 MB` per-file & `1 GB` total storage caps | **High** | Store `192 kbps` MP3 + `<5 MB` segment WAVs (Path A), or use `tailscale serve` + Mac SSD (Path B). |
| MacBook sleeps/offline when Brother submits a job | **Medium** | Persist jobs in PostgreSQL (`queued`), display `"Mac Inference Worker Offline — job queued safely"` in UI, auto-process on Mac wake. |
| Vercel Hobby `120s` proxy / `300s` function timeout | **High** | Never proxy `SPRING_F5` synthesis through Vercel Serverless; run synthesis asynchronously on Mac worker. |
