# Mac Worker Security Report — Personal Voice Studio (Step 3)

**Scope:** Security audit of `backend/app/services/supabase_client.py` and `backend/app/cloud_worker.py`.

---

## 1. Security Controls Verified

1. **Keychain-Only Credential Storage:**
   - `read_keychain_service_role_key()` reads `pvs-supabase-service-role-key` directly from macOS Keychain via `security find-generic-password`.
   - Zero secrets in source code, `.env` files, Git, frontend, or Vercel.
2. **Project Identity Pinning:**
   - `validate_project_url()` refuses any URL other than `https://your-project-ref.supabase.co`.
   - `verify_connection()` fails fast before engine initialization if the credential is missing or invalid.
3. **Zero Inbound Exposure:**
   - Worker makes **outbound HTTPS** requests only; no listening sockets, no FastAPI port exposure, no router port forwarding.
4. **Log Hygiene:**
   - `httpx` and `httpcore` loggers are restricted to `WARNING` to prevent URL/header leakage.
   - Worker logs only IDs (`job_id`, `segment_index`), durations, and sanitized error types — never `service_role` keys, `Authorization` headers, or private script text.
   - Verified `data/logs/cloud_worker.log` contains zero credentials.
5. **Upload Verification & 45 MB Cap:**
   - Enforces `MAX_CLOUD_OBJECT_BYTES = 45 * 1024 * 1024` (`47,185,920` bytes) locally before upload and verifies object existence (`GET /storage/v1/object/info/...`) before calling `complete_cloud_job`.

---

## 2. Conclusion

No security regressions or credential exposures found. Existing local FastAPI (`127.0.0.1:8000`) and frozen Stage 7F `SPRING_F5 + Vocos` settings remain completely intact.
