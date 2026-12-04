-- Personal Voice Studio — Step 4 Final Remaining Corrections:
-- 1. Lock parent voice_profiles row with FOR SHARE in validate_recording_ownership_and_paths()
--    to close concurrent owner_id update vs recording insert race under READ COMMITTED.
-- 2. Align raw path validation in PostgreSQL with Python validate_owner_storage_path():
--    max length 512, no '//', no trailing '/', no '.'/'..' segments, no percent-encoded
--    separators/traversal (%2e/%2f/%5c/%00/%3f/%23), no control characters.

CREATE OR REPLACE FUNCTION public.is_valid_owner_storage_path(p_path TEXT, p_owner_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    v_prefix TEXT := p_owner_id::text || '/';
BEGIN
    IF p_path IS NULL THEN
        RETURN FALSE;
    END IF;
    IF LENGTH(p_path) > 512 OR LENGTH(p_path) <= LENGTH(v_prefix) THEN
        RETURN FALSE;
    END IF;
    IF BTRIM(p_path) <> p_path THEN
        RETURN FALSE;
    END IF;
    IF p_path ~ '[\x00-\x1f\x7f]' THEN
        RETURN FALSE;
    END IF;
    IF LEFT(p_path, 1) = '/'
       OR RIGHT(p_path, 1) = '/'
       OR LEFT(p_path, LENGTH(v_prefix)) <> v_prefix
       OR POSITION('//' IN p_path) > 0
       OR POSITION('..' IN p_path) > 0
       OR POSITION('\' IN p_path) > 0
       OR POSITION('://' IN p_path) > 0
       OR POSITION('?' IN p_path) > 0
       OR POSITION('#' IN p_path) > 0 THEN
        RETURN FALSE;
    END IF;
    IF p_path ~ '(^|/)\.(/|$)' THEN
        RETURN FALSE;
    END IF;
    IF p_path ~* '%(2e|2f|5c|00|3f|23)' THEN
        RETURN FALSE;
    END IF;
    RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_recording_ownership_and_paths()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile_owner UUID;
BEGIN
    -- Lock parent voice_profiles row with FOR SHARE so concurrent owner_id updates serialize safely
    SELECT owner_id INTO v_profile_owner
    FROM public.voice_profiles
    WHERE id = NEW.profile_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Voice profile % does not exist.', NEW.profile_id;
    END IF;

    IF v_profile_owner IS DISTINCT FROM NEW.owner_id THEN
        RAISE EXCEPTION 'Recording owner_id (%) must match voice profile owner_id (%).', NEW.owner_id, v_profile_owner;
    END IF;

    IF NOT public.is_valid_owner_storage_path(NEW.storage_original_path, NEW.owner_id) THEN
        RAISE EXCEPTION 'Invalid storage_original_path: must be scoped under <owner_id>/ without unsafe characters.';
    END IF;

    IF NEW.storage_processed_path IS NOT NULL
       AND NOT public.is_valid_owner_storage_path(NEW.storage_processed_path, NEW.owner_id) THEN
        RAISE EXCEPTION 'Invalid storage_processed_path: must be scoped under <owner_id>/ without unsafe characters.';
    END IF;

    RETURN NEW;
END;
$$;

ALTER TABLE public.voice_profile_recordings
    DROP CONSTRAINT IF EXISTS chk_recording_original_path_owner_prefix,
    DROP CONSTRAINT IF EXISTS chk_recording_processed_path_owner_prefix;

ALTER TABLE public.voice_profile_recordings
    ADD CONSTRAINT chk_recording_original_path_owner_prefix
    CHECK (public.is_valid_owner_storage_path(storage_original_path, owner_id)),
    ADD CONSTRAINT chk_recording_processed_path_owner_prefix
    CHECK (
        storage_processed_path IS NULL
        OR public.is_valid_owner_storage_path(storage_processed_path, owner_id)
    );
