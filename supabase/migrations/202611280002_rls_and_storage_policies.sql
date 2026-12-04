-- Personal Voice Studio — Step 1 Security, 2-User Allowlist, RLS & Private Storage Policies

-- 1. Defense-in-depth 2-user allowlist on auth.users
CREATE OR REPLACE FUNCTION public.enforce_allowed_users()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
    IF NEW.email IS NULL OR LOWER(NEW.email) NOT IN ('owner@example.com', 'collaborator@example.com') THEN
        RAISE EXCEPTION 'Public registration is disabled. Only pre-approved studio users are permitted.';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_allowed_users ON auth.users;
CREATE TRIGGER trg_enforce_allowed_users
    BEFORE INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.enforce_allowed_users();

-- 2. Enable Row-Level Security on ALL public tables
ALTER TABLE public.voice_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_profile_recordings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scripts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generation_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generation_segments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generated_audio ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.worker_heartbeats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

-- 3. Revoke anonymous access and grant explicit authenticated permissions
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON
    public.voice_profiles,
    public.voice_profile_recordings,
    public.projects,
    public.scripts,
    public.generation_jobs,
    public.generation_segments,
    public.generated_audio
TO authenticated;

GRANT SELECT ON public.worker_heartbeats, public.app_settings TO authenticated;

-- 4. Owner-scoped RLS policies (owner_id = auth.uid())
DROP POLICY IF EXISTS voice_profiles_owner_all ON public.voice_profiles;
CREATE POLICY voice_profiles_owner_all ON public.voice_profiles
    FOR ALL TO authenticated
    USING (owner_id = auth.uid())
    WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS voice_profile_recordings_owner_all ON public.voice_profile_recordings;
CREATE POLICY voice_profile_recordings_owner_all ON public.voice_profile_recordings
    FOR ALL TO authenticated
    USING (owner_id = auth.uid())
    WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS projects_owner_all ON public.projects;
CREATE POLICY projects_owner_all ON public.projects
    FOR ALL TO authenticated
    USING (owner_id = auth.uid())
    WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS scripts_owner_all ON public.scripts;
CREATE POLICY scripts_owner_all ON public.scripts
    FOR ALL TO authenticated
    USING (owner_id = auth.uid())
    WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS generation_jobs_owner_all ON public.generation_jobs;
CREATE POLICY generation_jobs_owner_all ON public.generation_jobs
    FOR ALL TO authenticated
    USING (owner_id = auth.uid())
    WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS generation_segments_owner_all ON public.generation_segments;
CREATE POLICY generation_segments_owner_all ON public.generation_segments
    FOR ALL TO authenticated
    USING (owner_id = auth.uid())
    WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS generated_audio_owner_all ON public.generated_audio;
CREATE POLICY generated_audio_owner_all ON public.generated_audio
    FOR ALL TO authenticated
    USING (owner_id = auth.uid())
    WITH CHECK (owner_id = auth.uid());

-- Read-only status tables for authenticated users (worker updates via service_role)
DROP POLICY IF EXISTS worker_heartbeats_read ON public.worker_heartbeats;
CREATE POLICY worker_heartbeats_read ON public.worker_heartbeats
    FOR SELECT TO authenticated
    USING (TRUE);

DROP POLICY IF EXISTS app_settings_read ON public.app_settings;
CREATE POLICY app_settings_read ON public.app_settings
    FOR SELECT TO authenticated
    USING (TRUE);

-- 5. Private Storage Buckets (45 MB = 47,185,920 bytes limit)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
    (
        'voice-references',
        'voice-references',
        FALSE,
        47185920,
        ARRAY['audio/wav', 'audio/x-wav', 'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/flac', 'audio/ogg', 'video/mp4']
    ),
    (
        'generated-outputs',
        'generated-outputs',
        FALSE,
        47185920,
        ARRAY['audio/wav', 'audio/x-wav', 'audio/mpeg', 'application/x-subrip', 'text/plain']
    )
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 6. Storage RLS Policies: path must start with `<auth.uid()>/`
DROP POLICY IF EXISTS voice_refs_owner_select ON storage.objects;
CREATE POLICY voice_refs_owner_select ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'voice-references' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS voice_refs_owner_insert ON storage.objects;
CREATE POLICY voice_refs_owner_insert ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'voice-references' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS voice_refs_owner_update ON storage.objects;
CREATE POLICY voice_refs_owner_update ON storage.objects
    FOR UPDATE TO authenticated
    USING (bucket_id = 'voice-references' AND (storage.foldername(name))[1] = auth.uid()::text)
    WITH CHECK (bucket_id = 'voice-references' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS voice_refs_owner_delete ON storage.objects;
CREATE POLICY voice_refs_owner_delete ON storage.objects
    FOR DELETE TO authenticated
    USING (bucket_id = 'voice-references' AND (storage.foldername(name))[1] = auth.uid()::text);

-- generated-outputs: authenticated users can only read their own outputs (worker uploads via service_role)
DROP POLICY IF EXISTS generated_outputs_owner_select ON storage.objects;
CREATE POLICY generated_outputs_owner_select ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'generated-outputs' AND (storage.foldername(name))[1] = auth.uid()::text);
