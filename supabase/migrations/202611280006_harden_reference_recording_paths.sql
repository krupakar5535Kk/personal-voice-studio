-- Personal Voice Studio — Step 4: Database-Level Reference Recording Ownership & Path Protection
-- Enforces that voice_profile_recordings belong to the same owner_id as their parent
-- voice_profiles row and that storage paths are strictly scoped to `<owner_id>/...`
-- without path traversal, backslashes, or URI schemes.

CREATE OR REPLACE FUNCTION public.validate_recording_ownership_and_paths()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile_owner UUID;
    v_prefix TEXT;
BEGIN
    SELECT owner_id INTO v_profile_owner
    FROM public.voice_profiles
    WHERE id = NEW.profile_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Voice profile % does not exist.', NEW.profile_id;
    END IF;

    IF v_profile_owner IS DISTINCT FROM NEW.owner_id THEN
        RAISE EXCEPTION 'Recording owner_id (%) must match voice profile owner_id (%).', NEW.owner_id, v_profile_owner;
    END IF;

    v_prefix := NEW.owner_id::text || '/';

    IF NEW.storage_original_path IS NULL
       OR LEFT(NEW.storage_original_path, LENGTH(v_prefix)) <> v_prefix
       OR POSITION('..' IN NEW.storage_original_path) > 0
       OR POSITION('\' IN NEW.storage_original_path) > 0
       OR POSITION('://' IN NEW.storage_original_path) > 0 THEN
        RAISE EXCEPTION 'Invalid storage_original_path: must be scoped under <owner_id>/ without traversal.';
    END IF;

    IF NEW.storage_processed_path IS NOT NULL THEN
        IF LEFT(NEW.storage_processed_path, LENGTH(v_prefix)) <> v_prefix
           OR POSITION('..' IN NEW.storage_processed_path) > 0
           OR POSITION('\' IN NEW.storage_processed_path) > 0
           OR POSITION('://' IN NEW.storage_processed_path) > 0 THEN
            RAISE EXCEPTION 'Invalid storage_processed_path: must be scoped under <owner_id>/ without traversal.';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_recording_ownership_and_paths ON public.voice_profile_recordings;
CREATE TRIGGER trg_validate_recording_ownership_and_paths
    BEFORE INSERT OR UPDATE ON public.voice_profile_recordings
    FOR EACH ROW
    EXECUTE FUNCTION public.validate_recording_ownership_and_paths();

ALTER TABLE public.voice_profile_recordings
    DROP CONSTRAINT IF EXISTS chk_recording_original_path_owner_prefix,
    DROP CONSTRAINT IF EXISTS chk_recording_processed_path_owner_prefix;

ALTER TABLE public.voice_profile_recordings
    ADD CONSTRAINT chk_recording_original_path_owner_prefix
    CHECK (
        LEFT(storage_original_path, LENGTH(owner_id::text) + 1) = (owner_id::text || '/')
        AND POSITION('..' IN storage_original_path) = 0
        AND POSITION('\' IN storage_original_path) = 0
    ),
    ADD CONSTRAINT chk_recording_processed_path_owner_prefix
    CHECK (
        storage_processed_path IS NULL
        OR (
            LEFT(storage_processed_path, LENGTH(owner_id::text) + 1) = (owner_id::text || '/')
            AND POSITION('..' IN storage_processed_path) = 0
            AND POSITION('\' IN storage_processed_path) = 0
        )
    );
