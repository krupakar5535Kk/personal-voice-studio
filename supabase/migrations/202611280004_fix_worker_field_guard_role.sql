-- Fix role detection in enforce_job_state_transition() using auth.role()
-- instead of current_user inside SECURITY DEFINER trigger function.

CREATE OR REPLACE FUNCTION public.enforce_job_state_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_role TEXT := COALESCE(auth.role(), '');
    v_valid BOOLEAN := FALSE;
BEGIN
    -- Block browser/authenticated clients from mutating worker-owned fields directly
    IF v_role = 'authenticated' AND COALESCE(current_setting('pvs.trusted_rpc', TRUE), '') <> '1' THEN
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
            COALESCE(NEW.locked_by, NULLIF(v_role, ''), 'system'),
            COALESCE(NEW.error_message, '')
        );
    END IF;

    RETURN NEW;
END;
$$;
