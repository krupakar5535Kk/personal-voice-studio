-- Personal Voice Studio — Step 2 Security Hardening
-- Restrict authenticated browser clients to SELECT-only access on
-- generation_jobs, generation_segments, and generated_audio.
-- All user writes must go through validated SECURITY DEFINER RPCs;
-- all worker writes remain restricted to service_role.

REVOKE INSERT, UPDATE, DELETE ON
    public.generation_jobs,
    public.generation_segments,
    public.generated_audio
FROM authenticated;

GRANT SELECT ON
    public.generation_jobs,
    public.generation_segments,
    public.generated_audio
TO authenticated;

DROP POLICY IF EXISTS generation_jobs_owner_all ON public.generation_jobs;
CREATE POLICY generation_jobs_owner_select ON public.generation_jobs
    FOR SELECT TO authenticated
    USING (owner_id = auth.uid());

DROP POLICY IF EXISTS generation_segments_owner_all ON public.generation_segments;
CREATE POLICY generation_segments_owner_select ON public.generation_segments
    FOR SELECT TO authenticated
    USING (owner_id = auth.uid());

DROP POLICY IF EXISTS generated_audio_owner_all ON public.generated_audio;
CREATE POLICY generated_audio_owner_select ON public.generated_audio
    FOR SELECT TO authenticated
    USING (owner_id = auth.uid());
