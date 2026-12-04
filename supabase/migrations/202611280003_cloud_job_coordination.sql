-- Personal Voice Studio — Step 2: Cloud Job Coordination
-- Adds priority, retry tracking, idempotency, state-transition enforcement,
-- audit logging, user-safe RPCs, and worker-only atomic claiming/lease/completion RPCs.

-- 1. Extend public.generation_jobs with cloud coordination columns
ALTER TABLE public.generation_jobs
    ADD COLUMN IF NOT EXISTS priority INTEGER NOT NULL DEFAULT 100 CHECK (priority BETWEEN 1 AND 1000),
    ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
    ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 10),
    ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
    ADD COLUMN IF NOT EXISTS last_heartbeat_at TIMESTAMPTZ;

-- Update status CHECK constraint to include 'claimed' and 'processing'
ALTER TABLE public.generation_jobs
    DROP CONSTRAINT IF EXISTS generation_jobs_status_check;

ALTER TABLE public.generation_jobs
    ADD CONSTRAINT generation_jobs_status_check
    CHECK (status IN ('queued', 'claimed', 'processing', 'completed', 'partial_failed', 'failed', 'cancelled'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_jobs_owner_idempotency
    ON public.generation_jobs(owner_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_jobs_priority_queue
    ON public.generation_jobs(priority DESC, created_at ASC)
    WHERE status = 'queued' AND cancel_requested = FALSE;

-- 2. Audit log for job state transitions
CREATE TABLE IF NOT EXISTS public.job_state_events (
    id BIGSERIAL PRIMARY KEY,
    job_id TEXT NOT NULL REFERENCES public.generation_jobs(id) ON DELETE CASCADE,
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    from_status TEXT,
    to_status TEXT NOT NULL,
    actor TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.job_state_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.job_state_events FROM anon;
GRANT SELECT ON public.job_state_events TO authenticated;

DROP POLICY IF EXISTS job_state_events_owner_select ON public.job_state_events;
CREATE POLICY job_state_events_owner_select ON public.job_state_events
    FOR SELECT TO authenticated
    USING (owner_id = auth.uid());

CREATE INDEX IF NOT EXISTS idx_job_state_events_job
    ON public.job_state_events(job_id, created_at ASC);

-- 3. Server-side state transition & worker-column protection trigger
CREATE OR REPLACE FUNCTION public.enforce_job_state_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_role TEXT := COALESCE(current_setting('request.jwt.claim.role', TRUE), current_user);
    v_valid BOOLEAN := FALSE;
BEGIN
    -- Block browser/authenticated clients from mutating worker-owned fields directly
    IF v_role = 'authenticated' AND current_setting('pvs.trusted_rpc', TRUE) IS DISTINCT FROM '1' THEN
        IF NEW.locked_by IS DISTINCT FROM OLD.locked_by
           OR NEW.lease_expires_at IS DISTINCT FROM OLD.lease_expires_at
           OR NEW.attempt_count IS DISTINCT FROM OLD.attempt_count
           OR NEW.started_at IS DISTINCT FROM OLD.started_at
           OR NEW.completed_at IS DISTINCT FROM OLD.completed_at
           OR NEW.total_segments IS DISTINCT FROM OLD.total_segments
           OR NEW.completed_segments IS DISTINCT FROM OLD.completed_segments
           OR NEW.failed_segments IS DISTINCT FROM OLD.failed_segments
           OR NEW.last_heartbeat_at IS DISTINCT FROM OLD.last_heartbeat_at THEN
            RAISE EXCEPTION 'Worker-only fields cannot be modified by browser clients.';
        END IF;
        IF NEW.status IS DISTINCT FROM OLD.status THEN
            RAISE EXCEPTION 'Direct status updates are forbidden; use authorized job RPCs.';
        END IF;
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status THEN
        v_valid := CASE OLD.status
            WHEN 'queued' THEN NEW.status IN ('claimed', 'cancelled')
            WHEN 'claimed' THEN NEW.status IN ('processing', 'queued', 'failed', 'cancelled')
            WHEN 'processing' THEN NEW.status IN ('completed', 'partial_failed', 'failed', 'cancelled', 'queued')
            WHEN 'partial_failed' THEN NEW.status IN ('queued')
            WHEN 'failed' THEN NEW.status IN ('queued')
            WHEN 'cancelled' THEN NEW.status IN ('queued')
            WHEN 'completed' THEN NEW.status IN ('queued')
            ELSE FALSE
        END;

        IF NOT v_valid THEN
            RAISE EXCEPTION 'Invalid job status transition: % -> %', OLD.status, NEW.status;
        END IF;

        INSERT INTO public.job_state_events (job_id, owner_id, from_status, to_status, actor, reason)
        VALUES (
            NEW.id,
            NEW.owner_id,
            OLD.status,
            NEW.status,
            COALESCE(NEW.locked_by, v_role),
            COALESCE(NEW.error_message, '')
        );
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_job_state_transition ON public.generation_jobs;
CREATE TRIGGER trg_enforce_job_state_transition
    BEFORE UPDATE ON public.generation_jobs
    FOR EACH ROW
    EXECUTE FUNCTION public.enforce_job_state_transition();

-- Log initial queued event on insert
CREATE OR REPLACE FUNCTION public.log_job_created_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.job_state_events (job_id, owner_id, from_status, to_status, actor, reason)
    VALUES (NEW.id, NEW.owner_id, NULL, NEW.status, COALESCE(auth.uid()::text, current_user), 'Job submitted');
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_job_created_event ON public.generation_jobs;
CREATE TRIGGER trg_log_job_created_event
    AFTER INSERT ON public.generation_jobs
    FOR EACH ROW
    EXECUTE FUNCTION public.log_job_created_event();

-- 4. User-callable RPCs (authenticated users only; scoped to auth.uid())

CREATE OR REPLACE FUNCTION public.submit_cloud_job(
    p_job_id TEXT,
    p_project_id TEXT,
    p_script_id TEXT,
    p_profile_id TEXT,
    p_recording_id TEXT,
    p_language TEXT,
    p_text_source TEXT,
    p_chunk_max_chars INT,
    p_pause_ms INT,
    p_segments JSONB,
    p_priority INT DEFAULT 100,
    p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.generation_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_existing public.generation_jobs;
    v_job public.generation_jobs;
    v_seg JSONB;
    v_seg_count INT := 0;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    IF p_idempotency_key IS NOT NULL THEN
        SELECT * INTO v_existing
        FROM public.generation_jobs
        WHERE owner_id = v_uid AND idempotency_key = p_idempotency_key;
        IF FOUND THEN
            RETURN v_existing;
        END IF;
    END IF;

    -- Verify caller owns project, script, profile, and recording
    IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id = p_project_id AND owner_id = v_uid AND status = 'active') THEN
        RAISE EXCEPTION 'Active project not found or access denied.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.scripts WHERE id = p_script_id AND project_id = p_project_id AND owner_id = v_uid) THEN
        RAISE EXCEPTION 'Script not found or access denied.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.voice_profiles WHERE id = p_profile_id AND owner_id = v_uid AND status = 'active') THEN
        RAISE EXCEPTION 'Active voice profile not found or access denied.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.voice_profile_recordings WHERE id = p_recording_id AND profile_id = p_profile_id AND owner_id = v_uid AND validation_status = 'valid') THEN
        RAISE EXCEPTION 'Valid reference recording not found or access denied.';
    END IF;

    IF p_segments IS NULL OR jsonb_typeof(p_segments) <> 'array' OR jsonb_array_length(p_segments) = 0 THEN
        RAISE EXCEPTION 'At least one text segment is required.';
    END IF;

    v_seg_count := jsonb_array_length(p_segments);

    INSERT INTO public.generation_jobs (
        id, owner_id, project_id, script_id, profile_id, recording_id,
        language, text_source, chunk_max_chars, pause_ms, status,
        total_segments, completed_segments, failed_segments,
        priority, idempotency_key, created_at, updated_at
    ) VALUES (
        p_job_id, v_uid, p_project_id, p_script_id, p_profile_id, p_recording_id,
        p_language, p_text_source, p_chunk_max_chars, p_pause_ms, 'queued',
        v_seg_count, 0, 0,
        p_priority, p_idempotency_key, NOW(), NOW()
    )
    RETURNING * INTO v_job;

    FOR v_seg IN SELECT * FROM jsonb_array_elements(p_segments) LOOP
        INSERT INTO public.generation_segments (
            id, owner_id, job_id, segment_index, text_chunk, status, created_at, updated_at
        ) VALUES (
            v_seg->>'id',
            v_uid,
            p_job_id,
            (v_seg->>'segment_index')::INT,
            v_seg->>'text_chunk',
            'pending',
            NOW(),
            NOW()
        );
    END LOOP;

    RETURN v_job;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_cloud_job(p_job_id TEXT)
RETURNS public.generation_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_job public.generation_jobs;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    SELECT * INTO v_job
    FROM public.generation_jobs
    WHERE id = p_job_id AND owner_id = v_uid
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Job not found or access denied.';
    END IF;

    IF v_job.status IN ('completed', 'failed', 'cancelled') THEN
        RAISE EXCEPTION 'Cannot cancel job in % state.', v_job.status;
    END IF;

    PERFORM set_config('pvs.trusted_rpc', '1', TRUE);

    IF v_job.status = 'queued' THEN
        UPDATE public.generation_segments
        SET status = 'cancelled', updated_at = NOW()
        WHERE job_id = p_job_id AND status = 'pending';

        UPDATE public.generation_jobs
        SET status = 'cancelled',
            cancel_requested = TRUE,
            locked_by = NULL,
            lease_expires_at = NULL,
            updated_at = NOW()
        WHERE id = p_job_id
        RETURNING * INTO v_job;
    ELSE
        UPDATE public.generation_jobs
        SET cancel_requested = TRUE,
            updated_at = NOW()
        WHERE id = p_job_id
        RETURNING * INTO v_job;
    END IF;

    RETURN v_job;
END;
$$;

CREATE OR REPLACE FUNCTION public.retry_cloud_job(p_job_id TEXT)
RETURNS public.generation_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_job public.generation_jobs;
    v_reset_count INT := 0;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    SELECT * INTO v_job
    FROM public.generation_jobs
    WHERE id = p_job_id AND owner_id = v_uid
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Job not found or access denied.';
    END IF;

    IF v_job.status IN ('claimed', 'processing', 'queued') THEN
        RAISE EXCEPTION 'Job is already % and cannot be retried now.', v_job.status;
    END IF;

    UPDATE public.generation_segments
    SET status = 'pending', error_message = NULL, updated_at = NOW()
    WHERE job_id = p_job_id AND status IN ('failed', 'cancelled');

    GET DIAGNOSTICS v_reset_count = ROW_COUNT;
    IF v_reset_count = 0 THEN
        RAISE EXCEPTION 'No failed or cancelled segments available to retry.';
    END IF;

    PERFORM set_config('pvs.trusted_rpc', '1', TRUE);

    UPDATE public.generation_jobs
    SET status = 'queued',
        cancel_requested = FALSE,
        failed_segments = 0,
        error_message = NULL,
        locked_by = NULL,
        lease_expires_at = NULL,
        updated_at = NOW()
    WHERE id = p_job_id
    RETURNING * INTO v_job;

    RETURN v_job;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_cloud_job(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INT, INT, JSONB, INT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_cloud_job(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.retry_cloud_job(TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.submit_cloud_job(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INT, INT, JSONB, INT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_cloud_job(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.retry_cloud_job(TEXT) TO authenticated;

-- 5. Worker-only RPCs (service_role ONLY — browser clients forbidden)

CREATE OR REPLACE FUNCTION public.reclaim_stale_jobs()
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_row RECORD;
    v_reclaimed INT := 0;
BEGIN
    PERFORM set_config('pvs.trusted_rpc', '1', TRUE);

    FOR v_row IN
        SELECT * FROM public.generation_jobs
        WHERE status IN ('claimed', 'processing')
          AND lease_expires_at IS NOT NULL
          AND lease_expires_at < NOW()
        FOR UPDATE SKIP LOCKED
    LOOP
        IF v_row.cancel_requested THEN
            UPDATE public.generation_segments
            SET status = 'cancelled', updated_at = NOW()
            WHERE job_id = v_row.id AND status IN ('pending', 'running');

            UPDATE public.generation_jobs
            SET status = 'cancelled',
                locked_by = NULL,
                lease_expires_at = NULL,
                error_message = 'Cancelled after lease expiry.',
                updated_at = NOW()
            WHERE id = v_row.id;
        ELSIF v_row.attempt_count < v_row.max_attempts THEN
            UPDATE public.generation_segments
            SET status = 'pending', updated_at = NOW()
            WHERE job_id = v_row.id AND status = 'running';

            UPDATE public.generation_jobs
            SET status = 'queued',
                locked_by = NULL,
                lease_expires_at = NULL,
                error_message = 'Recovered from expired worker lease.',
                updated_at = NOW()
            WHERE id = v_row.id;
        ELSE
            UPDATE public.generation_segments
            SET status = 'failed', error_message = 'Max worker retry attempts exceeded.', updated_at = NOW()
            WHERE job_id = v_row.id AND status IN ('pending', 'running');

            UPDATE public.generation_jobs
            SET status = 'failed',
                locked_by = NULL,
                lease_expires_at = NULL,
                error_message = 'Exceeded maximum retry attempts after lease expiration.',
                updated_at = NOW()
            WHERE id = v_row.id;
        END IF;
        v_reclaimed := v_reclaimed + 1;
    END LOOP;

    RETURN v_reclaimed;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_next_job(p_worker_id TEXT, p_lease_seconds INT DEFAULT 300)
RETURNS SETOF public.generation_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_job_id TEXT;
    v_job public.generation_jobs;
BEGIN
    IF p_worker_id IS NULL OR LENGTH(TRIM(p_worker_id)) = 0 THEN
        RAISE EXCEPTION 'worker_id is required.';
    END IF;

    -- Serialize all claim attempts globally so only 1 job is active on the Mac CPU
    PERFORM pg_advisory_xact_lock(hashtext('pvs_global_inference_slot'));
    PERFORM public.reclaim_stale_jobs();

    IF EXISTS (
        SELECT 1 FROM public.generation_jobs
        WHERE status IN ('claimed', 'processing')
    ) THEN
        RETURN;
    END IF;

    SELECT id INTO v_job_id
    FROM public.generation_jobs
    WHERE status = 'queued' AND cancel_requested = FALSE
    ORDER BY priority DESC, created_at ASC
    FOR UPDATE SKIP LOCKED
    LIMIT 1;

    IF v_job_id IS NULL THEN
        RETURN;
    END IF;

    PERFORM set_config('pvs.trusted_rpc', '1', TRUE);

    UPDATE public.generation_jobs
    SET status = 'claimed',
        locked_by = p_worker_id,
        lease_expires_at = NOW() + make_interval(secs => GREATEST(30, p_lease_seconds)),
        attempt_count = attempt_count + 1,
        last_heartbeat_at = NOW(),
        error_message = NULL,
        updated_at = NOW()
    WHERE id = v_job_id
    RETURNING * INTO v_job;

    RETURN NEXT v_job;
END;
$$;

CREATE OR REPLACE FUNCTION public.start_claimed_job(p_job_id TEXT, p_worker_id TEXT)
RETURNS public.generation_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_job public.generation_jobs;
BEGIN
    PERFORM set_config('pvs.trusted_rpc', '1', TRUE);

    UPDATE public.generation_jobs
    SET status = 'processing',
        started_at = COALESCE(started_at, NOW()),
        last_heartbeat_at = NOW(),
        updated_at = NOW()
    WHERE id = p_job_id
      AND locked_by = p_worker_id
      AND status = 'claimed'
    RETURNING * INTO v_job;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Job % is not claimed by worker %.', p_job_id, p_worker_id;
    END IF;

    RETURN v_job;
END;
$$;

CREATE OR REPLACE FUNCTION public.renew_job_lease(
    p_job_id TEXT,
    p_worker_id TEXT,
    p_lease_seconds INT DEFAULT 300
)
RETURNS TABLE(renewed BOOLEAN, cancel_requested BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_cancel BOOLEAN;
BEGIN
    PERFORM set_config('pvs.trusted_rpc', '1', TRUE);

    UPDATE public.generation_jobs
    SET lease_expires_at = NOW() + make_interval(secs => GREATEST(30, p_lease_seconds)),
        last_heartbeat_at = NOW(),
        updated_at = NOW()
    WHERE id = p_job_id
      AND locked_by = p_worker_id
      AND status IN ('claimed', 'processing')
    RETURNING generation_jobs.cancel_requested INTO v_cancel;

    IF FOUND THEN
        RETURN QUERY SELECT TRUE, COALESCE(v_cancel, FALSE);
    ELSE
        RETURN QUERY SELECT FALSE, FALSE;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_segment_progress(
    p_job_id TEXT,
    p_worker_id TEXT,
    p_segment_index INT,
    p_status TEXT,
    p_duration_seconds DOUBLE PRECISION DEFAULT NULL,
    p_generation_time_seconds DOUBLE PRECISION DEFAULT NULL,
    p_error_message TEXT DEFAULT NULL
)
RETURNS public.generation_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_job public.generation_jobs;
    v_total INT;
    v_completed INT;
    v_failed INT;
BEGIN
    SELECT * INTO v_job
    FROM public.generation_jobs
    WHERE id = p_job_id AND locked_by = p_worker_id AND status IN ('claimed', 'processing')
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Job % is not actively locked by worker %.', p_job_id, p_worker_id;
    END IF;

    UPDATE public.generation_segments
    SET status = p_status,
        attempt_count = CASE WHEN p_status = 'running' THEN attempt_count + 1 ELSE attempt_count END,
        duration_seconds = COALESCE(p_duration_seconds, duration_seconds),
        generation_time_seconds = COALESCE(p_generation_time_seconds, generation_time_seconds),
        error_message = p_error_message,
        updated_at = NOW()
    WHERE job_id = p_job_id AND segment_index = p_segment_index;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Segment % not found on job %.', p_segment_index, p_job_id;
    END IF;

    SELECT
        COUNT(*)::INT,
        COUNT(*) FILTER (WHERE status = 'completed')::INT,
        COUNT(*) FILTER (WHERE status = 'failed')::INT
    INTO v_total, v_completed, v_failed
    FROM public.generation_segments
    WHERE job_id = p_job_id;

    PERFORM set_config('pvs.trusted_rpc', '1', TRUE);

    UPDATE public.generation_jobs
    SET total_segments = v_total,
        completed_segments = v_completed,
        failed_segments = v_failed,
        last_heartbeat_at = NOW(),
        updated_at = NOW()
    WHERE id = p_job_id
    RETURNING * INTO v_job;

    RETURN v_job;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_cloud_job(
    p_job_id TEXT,
    p_worker_id TEXT,
    p_audio_id TEXT,
    p_storage_wav_path TEXT,
    p_storage_mp3_path TEXT,
    p_storage_srt_path TEXT,
    p_wav_size_bytes BIGINT,
    p_mp3_size_bytes BIGINT,
    p_duration_seconds DOUBLE PRECISION,
    p_sample_rate INT,
    p_channels INT,
    p_format TEXT,
    p_rms_dbfs DOUBLE PRECISION,
    p_peak_amplitude DOUBLE PRECISION
)
RETURNS public.generation_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_job public.generation_jobs;
BEGIN
    SELECT * INTO v_job
    FROM public.generation_jobs
    WHERE id = p_job_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Job % not found.', p_job_id;
    END IF;

    -- Idempotent completion: if already completed, return without duplicating generated_audio
    IF v_job.status = 'completed' THEN
        RETURN v_job;
    END IF;

    IF v_job.locked_by IS DISTINCT FROM p_worker_id OR v_job.status <> 'processing' THEN
        RAISE EXCEPTION 'Job % cannot be completed by worker % from status %.', p_job_id, p_worker_id, v_job.status;
    END IF;

    IF (p_storage_mp3_path IS NULL OR LENGTH(TRIM(p_storage_mp3_path)) = 0)
       AND (p_storage_wav_path IS NULL OR LENGTH(TRIM(p_storage_wav_path)) = 0) THEN
        RAISE EXCEPTION 'Cannot complete job % without committed output storage artifact.', p_job_id;
    END IF;

    INSERT INTO public.generated_audio (
        id, owner_id, job_id, project_id, profile_id,
        storage_wav_path, storage_mp3_path, storage_srt_path,
        wav_size_bytes, mp3_size_bytes,
        duration_seconds, sample_rate, channels, format,
        rms_dbfs, peak_amplitude, created_at, updated_at
    ) VALUES (
        p_audio_id, v_job.owner_id, p_job_id, v_job.project_id, v_job.profile_id,
        p_storage_wav_path, p_storage_mp3_path, p_storage_srt_path,
        p_wav_size_bytes, p_mp3_size_bytes,
        p_duration_seconds, p_sample_rate, p_channels, p_format,
        p_rms_dbfs, p_peak_amplitude, NOW(), NOW()
    )
    ON CONFLICT (job_id) DO NOTHING;

    PERFORM set_config('pvs.trusted_rpc', '1', TRUE);

    UPDATE public.generation_jobs
    SET status = 'completed',
        completed_at = NOW(),
        locked_by = NULL,
        lease_expires_at = NULL,
        error_message = NULL,
        updated_at = NOW()
    WHERE id = p_job_id
    RETURNING * INTO v_job;

    RETURN v_job;
END;
$$;

CREATE OR REPLACE FUNCTION public.fail_cloud_job(
    p_job_id TEXT,
    p_worker_id TEXT,
    p_error_message TEXT,
    p_partial BOOLEAN DEFAULT FALSE
)
RETURNS public.generation_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_job public.generation_jobs;
    v_target_status TEXT := CASE WHEN p_partial THEN 'partial_failed' ELSE 'failed' END;
BEGIN
    SELECT * INTO v_job
    FROM public.generation_jobs
    WHERE id = p_job_id AND locked_by = p_worker_id AND status IN ('claimed', 'processing')
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Job % is not actively locked by worker %.', p_job_id, p_worker_id;
    END IF;

    PERFORM set_config('pvs.trusted_rpc', '1', TRUE);

    UPDATE public.generation_jobs
    SET status = v_target_status,
        locked_by = NULL,
        lease_expires_at = NULL,
        error_message = COALESCE(p_error_message, 'Job failed.'),
        updated_at = NOW()
    WHERE id = p_job_id
    RETURNING * INTO v_job;

    RETURN v_job;
END;
$$;

REVOKE ALL ON FUNCTION public.reclaim_stale_jobs() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_next_job(TEXT, INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.start_claimed_job(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.renew_job_lease(TEXT, TEXT, INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_segment_progress(TEXT, TEXT, INT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_cloud_job(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BIGINT, BIGINT, DOUBLE PRECISION, INT, INT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fail_cloud_job(TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.reclaim_stale_jobs() TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_next_job(TEXT, INT) TO service_role;
GRANT EXECUTE ON FUNCTION public.start_claimed_job(TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.renew_job_lease(TEXT, TEXT, INT) TO service_role;
GRANT EXECUTE ON FUNCTION public.update_segment_progress(TEXT, TEXT, INT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_cloud_job(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BIGINT, BIGINT, DOUBLE PRECISION, INT, INT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION) TO service_role;
GRANT EXECUTE ON FUNCTION public.fail_cloud_job(TEXT, TEXT, TEXT, BOOLEAN) TO service_role;
