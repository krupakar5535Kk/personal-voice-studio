# Cloud Job Coordination Implementation — Personal Voice Studio (Step 2)

**Supabase Project:** `<SUPABASE_PROJECT_REF>` (`ap-south-1`)  
**Scope:** Step 2 only (PostgreSQL queue, atomic claiming, lease renewal, stale recovery, cancellation, retry, audit logging, and strict RLS/RPC authorization).

---

## 1. Applied Migrations

| Migration File | Purpose |
| --- | --- |
| [202611280003_cloud_job_coordination.sql](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/supabase/migrations/202611280003_cloud_job_coordination.sql) | Extends `generation_jobs` with `priority`, `attempt_count`, `max_attempts`, `idempotency_key`, `last_heartbeat_at`, and `claimed`/`processing` states; adds `job_state_events` audit table; installs state transition & audit triggers; creates user-safe & worker-only RPCs. |
| [202611280004_fix_worker_field_guard_role.sql](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/supabase/migrations/202611280004_fix_worker_field_guard_role.sql) | Updates `enforce_job_state_transition()` to use `auth.role()` instead of `current_user` inside the `SECURITY DEFINER` trigger so browser `authenticated` clients are strictly blocked from mutating worker-owned fields (`locked_by`, `lease_expires_at`, `status`, etc.). |
| [202611280005_harden_cloud_job_write_permissions.sql](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/supabase/migrations/202611280005_harden_cloud_job_write_permissions.sql) | Revokes direct `INSERT`, `UPDATE`, `DELETE` from `authenticated` on `generation_jobs`, `generation_segments`, and `generated_audio` and replaces `FOR ALL` RLS policies with owner-scoped `FOR SELECT` policies so all user mutations flow exclusively through validated `SECURITY DEFINER` RPCs. |

---

## 2. Cloud Job Lifecycle Diagram

```
                    submit_cloud_job()
                           │
                           ▼
                       ┌────────┐
      ┌───────────────►│ queued │◄──────────────────────────┐
      │                └───┬──┬─┘                           │
      │                    │  │                             │
      │  cancel_cloud_job()│  │ claim_next_job()            │ retry_cloud_job() /
      │  (from queued)     │  │ (advisory lock +            │ reclaim_stale_jobs()
      │                    │  │  FOR UPDATE SKIP LOCKED)    │ (attempt_count < max_attempts)
      │                    ▼  ▼                             │
      │              ┌───────────┐    start_claimed_job()   │
      │              │  claimed  ├──────────────────┐       │
      │              └─────┬─────┘                  ▼       │
      │                    │                 ┌────────────┐ │
      │                    │                 │ processing ├─┘
      │                    │                 └─┬────┬───┬─┘
      │                    │                   │    │   │
      │                    │  complete_cloud_job│   │   │ fail_cloud_job() /
      │                    │  (idempotent,      │   │   │ max_attempts exceeded
      │                    │   artifact check)  │   │   ▼
      │                    │                   │   │  ┌─────────────────────────┐
      │                    ▼                   ▼   │  │ failed / partial_failed │
      │              ┌───────────┐       ┌───────────┴┐ └─────────────────────────┘
      └──────────────┤ cancelled │       │ completed  │
                     └───────────┘       └────────────┘
```

---

## 3. Database Functions & Authorization Boundaries

### User-Callable RPCs (`authenticated` role only, scoped to `auth.uid()`)
1. `submit_cloud_job(...)`: Validates `auth.uid()` owns the active project, script, active voice profile, and valid recording; enforces `(owner_id, idempotency_key)` uniqueness; inserts `generation_jobs` (`queued`) and `generation_segments` (`pending`) atomically.
2. `cancel_cloud_job(p_job_id)`: Verifies ownership; rejects terminal jobs; cancels `queued` jobs immediately or sets `cancel_requested = TRUE` for `claimed`/`processing` jobs.
3. `retry_cloud_job(p_job_id)`: Verifies ownership; resets `failed`/`cancelled` segments to `pending` and re-queues the job.

### Worker-Only RPCs (`service_role` only; revoked from `PUBLIC`, `anon`, and `authenticated`)
1. `reclaim_stale_jobs()`: Recovers `claimed`/`processing` jobs with expired `lease_expires_at` (`queued` if `attempt_count < max_attempts`, `failed` if exhausted, `cancelled` if `cancel_requested = TRUE`).
2. `claim_next_job(p_worker_id, p_lease_seconds)`: Acquires `pg_advisory_xact_lock(hashtext('pvs_global_inference_slot'))`, runs `reclaim_stale_jobs()`, refuses to claim if **any** job is already `claimed` or `processing` (preserving 1 active inference job at a time), and claims the highest-priority oldest queued job (`ORDER BY priority DESC, created_at ASC FOR UPDATE SKIP LOCKED`).
3. `start_claimed_job(p_job_id, p_worker_id)`: Transitions `claimed -> processing` and sets `started_at`.
4. `renew_job_lease(p_job_id, p_worker_id, p_lease_seconds)`: Extends `lease_expires_at` & `last_heartbeat_at` and returns live `cancel_requested` flag.
5. `update_segment_progress(...)`: Updates segment status/metrics and refreshes `total_segments`, `completed_segments`, `failed_segments`.
6. `complete_cloud_job(...)`: Requires non-empty output storage path (`p_storage_mp3_path` or `p_storage_wav_path`), upserts `generated_audio` (`ON CONFLICT (job_id) DO NOTHING`), and is idempotent if already `completed`.
7. `fail_cloud_job(...)`: Transitions `claimed`/`processing` to `failed` or `partial_failed` and clears worker lock/lease.

---

## 4. Compatibility & Preservation

- `backend/` (FastAPI + SQLite), `frontend/`, `src/SPRING_F5/`, Vocos checkpoints, and Stage 7F frozen CPU settings were **not** modified.
- Mac outbound worker (`Step 3`) and LaunchAgent (`Step 6`) were **not** implemented yet.
