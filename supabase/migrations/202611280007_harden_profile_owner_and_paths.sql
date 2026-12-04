-- Personal Voice Studio — Step 4 Final Corrections:
-- 1. Prevent changing voice_profiles.owner_id when recordings exist.
-- 2. Align CHECK constraints and trigger on voice_profile_recordings for
--    consistent path validation (prefix, no '..', '\', '://', '?', '#', leading '/', whitespace).

CREATE OR REPLACE FUNCTION public.prevent_profile_owner_change_with_recordings()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
        IF EXISTS (SELECT 1 FROM public.voice_profile_recordings WHERE profile_id = OLD.id) THEN
            RAISE EXCEPTION 'Cannot change voice_profiles.owner_id while child recordings exist.';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_profile_owner_change ON public.voice_profiles;
CREATE TRIGGER trg_prevent_profile_owner_change
    BEFORE UPDATE OF owner_id ON public.voice_profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_profile_owner_change_with_recordings();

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
       OR BTRIM(NEW.storage_original_path) <> NEW.storage_original_path
       OR LENGTH(NEW.storage_original_path) <= LENGTH(v_prefix)
       OR LEFT(NEW.storage_original_path, LENGTH(v_prefix)) <> v_prefix
       OR LEFT(NEW.storage_original_path, 1) = '/'
       OR POSITION('..' IN NEW.storage_original_path) > 0
       OR POSITION('\' IN NEW.storage_original_path) > 0
       OR POSITION('://' IN NEW.storage_original_path) > 0
       OR POSITION('?' IN NEW.storage_original_path) > 0
       OR POSITION('#' IN NEW.storage_original_path) > 0 THEN
        RAISE EXCEPTION 'Invalid storage_original_path: must be scoped under <owner_id>/ without unsafe characters.';
    END IF;

    IF NEW.storage_processed_path IS NOT NULL THEN
        IF BTRIM(NEW.storage_processed_path) <> NEW.storage_processed_path
           OR LENGTH(NEW.storage_processed_path) <= LENGTH(v_prefix)
           OR LEFT(NEW.storage_processed_path, LENGTH(v_prefix)) <> v_prefix
           OR LEFT(NEW.storage_processed_path, 1) = '/'
           OR POSITION('..' IN NEW.storage_processed_path) > 0
           OR POSITION('\' IN NEW.storage_processed_path) > 0
           OR POSITION('://' IN NEW.storage_processed_path) > 0
           OR POSITION('?' IN NEW.storage_processed_path) > 0
           OR POSITION('#' IN NEW.storage_processed_path) > 0 THEN
            RAISE EXCEPTION 'Invalid storage_processed_path: must be scoped under <owner_id>/ without unsafe characters.';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

ALTER TABLE public.voice_profile_recordings
    DROP CONSTRAINT IF EXISTS chk_recording_original_path_owner_prefix,
    DROP CONSTRAINT IF EXISTS chk_recording_processed_path_owner_prefix;

ALTER TABLE public.voice_profile_recordings
    ADD CONSTRAINT chk_recording_original_path_owner_prefix
    CHECK (
        BTRIM(storage_original_path) = storage_original_path
        AND LENGTH(storage_original_path) > LENGTH(owner_id::text) + 1
        AND LEFT(storage_original_path, LENGTH(owner_id::text) + 1) = (owner_id::text || '/')
        AND LEFT(storage_original_path, 1) <> '/'
        AND POSITION('..' IN storage_original_path) = 0
        AND POSITION('\' IN storage_original_path) = 0
        AND POSITION('://' IN storage_original_path) = 0
        AND POSITION('?' IN storage_original_path) = 0
        AND POSITION('#' IN storage_original_path) = 0
    ),
    ADD CONSTRAINT chk_recording_processed_path_owner_prefix
    CHECK (
        storage_processed_path IS NULL
        OR (
            BTRIM(storage_processed_path) = storage_processed_path
            AND LENGTH(storage_processed_path) > LENGTH(owner_id::text) + 1
            AND LEFT(storage_processed_path, LENGTH(owner_id::text) + 1) = (owner_id::text || '/')
            AND LEFT(storage_processed_path, 1) <> '/'
            AND POSITION('..' IN storage_processed_path) = 0
            AND POSITION('\' IN storage_processed_path) = 0
            AND POSITION('://' IN storage_processed_path) = 0
            AND POSITION('?' IN storage_processed_path) = 0
            AND POSITION('#' IN storage_processed_path) = 0
        )
    );
