# Cloud Job Coordination Test Report — Personal Voice Studio (Step 2)

**Target Database:** Live Supabase PostgreSQL (`<SUPABASE_PROJECT_REF>`)  
**Test Execution:** Live end-to-end REST/RPC tests using real signed JWTs for `owner@example.com` (User A) and `collaborator@example.com` (User B), anonymous publishable key, and Mac Keychain `service_role` key (`ALL_TESTS_PASSED`).

---

## 1. Security Finding Caught & Fixed During Testing

During the initial live test run (`task-1932`), direct `PATCH /rest/v1/generation_jobs` by User A attempting to mutate `locked_by` returned `HTTP 200` because `enforce_job_state_transition()` fell back to `current_user` (`postgres` inside a `SECURITY DEFINER` trigger) instead of `auth.role()`.

- **Fix Applied:** Created and pushed [202611280004_fix_worker_field_guard_role.sql](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/supabase/migrations/202611280004_fix_worker_field_guard_role.sql) switching role inspection to `COALESCE(auth.role(), '')`.
- **Re-Test Verification (`task-1937`):** Direct `PATCH` of `locked_by` by User A was rejected (`HTTP >= 400`), and all 10 tests passed.

---

## 2. Live Database Test Results (10 / 10 PASS)

| # | Test Case | Result | Verified Behavior |
| --- | --- | --- | --- |
| **1** | Both users submit jobs + idempotency | **PASS** | `owner@example.com` and `collaborator@example.com` both submitted jobs via `submit_cloud_job`; duplicate `idempotency_key` returned the original job without creating a second row. |
| **2** | User A cannot access User B's jobs | **PASS** | `GET /rest/v1/generation_jobs` as User A returned `[]` for User B's job; `cancel_cloud_job` failed (`>= 400`). |
| **3** | User B cannot access User A's jobs | **PASS** | `GET /rest/v1/generation_jobs` as User B returned `[]` for User A's job; `cancel_cloud_job` failed (`>= 400`). |
| **4** | Anonymous denied & browser blocked from worker ops | **PASS** | Anonymous `GET` returned `HTTP 401`; browser JWT `claim_next_job` returned `401/403`; direct `PATCH` of `locked_by` rejected (`>= 400`). |
| **5** | Two simultaneous `claim_next_job` calls | **PASS** | Concurrent `ThreadPoolExecutor` calls from `mac-worker-1` and `mac-worker-2` resulted in exactly 1 winner and 1 empty result (`[]`). |
| **6** | Deterministic priority + FIFO order | **PASS** | Job with `priority = 200` (`job_a2`) was claimed ahead of `priority = 100` jobs (`job_a1`, `job_b1`). |
| **7** | Lease renewal & expired lease recovery | **PASS** | `renew_job_lease` returned `renewed: true`; forcing `lease_expires_at` into the past allowed `reclaim_stale_jobs()` to return `1` and `claim_next_job` to re-claim with `attempt_count = 2`. |
| **8** | Idempotent completion | **PASS** | Calling `complete_cloud_job` twice for `job_a2` succeeded cleanly and left exactly `1` row in `generated_audio`. |
| **9** | Cancellation & retry rules | **PASS** | `cancel_cloud_job` transitioned queued `job_a1` to `cancelled`; `retry_cloud_job` reset it cleanly to `queued` (`cancel_requested = false`). |
| **10** | Invalid state transitions rejected | **PASS** | `completed -> processing` and `queued -> completed` transitions were rejected by `trg_enforce_job_state_transition` (`>= 400`). |

All temporary test fixtures were cleaned up automatically after verification. After applying `202611280005_harden_cloud_job_write_permissions.sql`, all 10 integration tests were re-run (`task-1958`) and passed (`10/10 PASS`). No unresolved issues remain for Step 2.
