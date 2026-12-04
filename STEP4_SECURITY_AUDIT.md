# Step 4 Security Audit — Personal Voice Studio

**Scope:** Verification of reference recording ownership, database path constraints, audio upload integrity, and shared engine locking.

---

## 1. Closed Audit Findings

1. **Confused-Deputy Reference Download (Closed):**
   - **Database:** `202611280006_harden_reference_recording_paths.sql` blocks any `voice_profile_recordings` row whose `owner_id` mismatches its parent `voice_profiles.owner_id` or whose `storage_original_path`/`storage_processed_path` lacks `<owner_id>/` or contains `..`, `\`, or `://`.
   - **Worker:** `CloudInferenceWorker.validate_reference_recording_access()` enforces `recording.owner_id == job.owner_id`, `recording.profile_id == job.profile_id`, `recording.id == job.recording_id`, `validation_status == 'valid'`, bucket `voice-references`, and `validate_owner_storage_path()` before downloading.
2. **Remote Object Size Verification (Closed):**
   - `SupabaseWorkerClient.upload_storage_object()` now verifies `bucket_id`, `name`, and exact `metadata.size == size_bytes` from `GET /storage/v1/object/info/...` before `complete_cloud_job` can run.
3. **16 GB RAM Coexistence Risk (Closed):**
   - Both local `VoiceEngineService` (`main.py`) and `cloud_worker.py` now share `data/logs/pvs_engine.lock` (`SharedEngineLock`), preventing two simultaneous `SPRING_F5 + Vocos` model loads.

---

## 2. Remaining Risks

- If local FastAPI (`main.py`) is started while `cloud_worker` holds `pvs_engine.lock`, local FastAPI remains up (`engine.ready = False`, `status = "locked_by_other_worker"`) until `cloud_worker` stops and FastAPI is restarted/re-initialized.
- Step 5 (Vercel frontend Supabase integration) and Step 6 (`LaunchAgent`) are pending their respective steps.
