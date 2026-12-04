# Cloud Job Security Hardening Report — Personal Voice Studio (Step 2)

**Supabase Project:** `<SUPABASE_PROJECT_REF>`  
**Migration:** [202611280005_harden_cloud_job_write_permissions.sql](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/supabase/migrations/202611280005_harden_cloud_job_write_permissions.sql)

---

## 1. Permissions Before vs. After

| Table | Before (`202611280002`) | After (`202611280005`) |
| --- | --- | --- |
| `public.generation_jobs` | `authenticated`: `SELECT, INSERT, UPDATE, DELETE` (`FOR ALL` RLS) | `authenticated`: **`SELECT` only** (`generation_jobs_owner_select`); writes via `submit_cloud_job`, `cancel_cloud_job`, `retry_cloud_job` |
| `public.generation_segments` | `authenticated`: `SELECT, INSERT, UPDATE, DELETE` (`FOR ALL` RLS) | `authenticated`: **`SELECT` only** (`generation_segments_owner_select`); writes via `submit_cloud_job`, `retry_cloud_job`, `service_role` |
| `public.generated_audio` | `authenticated`: `SELECT, INSERT, UPDATE, DELETE` (`FOR ALL` RLS) | `authenticated`: **`SELECT` only** (`generated_audio_owner_select`); writes via `complete_cloud_job` (`service_role`) |

`service_role` retains full worker permissions; `anon` has zero privileges on all tables.

---

## 2. Live Database Verification Results (`task-1958` — All PASS)

| Check | Result | Observed Evidence (HTTP + Database State) |
| --- | --- | --- |
| **User A direct `INSERT`/`UPDATE`/`DELETE` on `generation_jobs`** | **PASS** | All 3 returned `HTTP 403`; `service_role` inspection confirmed fake row absent (`[]`) and existing row `error_message` unchanged. |
| **User A direct `INSERT`/`UPDATE`/`DELETE` on `generation_segments`** | **PASS** | All 3 returned `HTTP 403`; `service_role` inspection confirmed fake segment absent (`[]`) and existing `text_chunk` unchanged (`"Hi."`). |
| **User A direct `INSERT`/`UPDATE`/`DELETE` on `generated_audio`** | **PASS** | All 3 returned `HTTP 403`; `service_role` inspection confirmed fake audio absent (`[]`) and existing `format` unchanged (`"mp3+srt"`). |
| **User A own `SELECT` & User B isolation** | **PASS** | User A read own job, segment, and audio (`len == 1` each); User B read `[]` for all 3. |
| **Authorized RPCs (`submit_cloud_job`, `cancel_cloud_job`, `retry_cloud_job`)** | **PASS** | Verified end-to-end as `authenticated` users in `test_step2_hardening.py` and `test_step2_cloud_jobs.py`. |
| **Worker-only RPCs & global single-worker locking** | **PASS** | Browser `claim_next_job` rejected (`401/403`); `service_role` worker lifecycle succeeded; all **10/10** integration tests re-passed (`task-1958`). |

---

## 3. Remaining Vulnerabilities

None identified for Step 2 cloud job coordination.
