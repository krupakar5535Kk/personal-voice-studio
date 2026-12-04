-- Personal Voice Studio — Step 1 Cloud PostgreSQL Schema
-- Mirrors Stage 8 SQLite schema (001_initial.sql) with multi-user owner_id,
-- cloud job locking/lease columns, worker_heartbeats, and frozen Stage 7F config.

CREATE TABLE IF NOT EXISTS public.voice_profiles (
    id TEXT PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    display_name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    owner_label TEXT NOT NULL,
    consent_confirmed BOOLEAN NOT NULL CHECK (consent_confirmed = TRUE),
    consent_confirmed_at TIMESTAMPTZ,
    active_recording_id TEXT,
    supported_languages JSONB NOT NULL DEFAULT '["en","te"]'::jsonb,
    inference_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL CHECK (status IN ('pending', 'active', 'processing', 'failed', 'archived')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.voice_profile_recordings (
    id TEXT PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    profile_id TEXT NOT NULL REFERENCES public.voice_profiles(id) ON DELETE CASCADE,
    original_filename TEXT NOT NULL,
    storage_original_path TEXT NOT NULL,
    original_sha256 TEXT NOT NULL,
    storage_processed_path TEXT,
    processed_sha256 TEXT,
    reference_transcript TEXT NOT NULL DEFAULT '',
    language TEXT NOT NULL CHECK (language IN ('en', 'te')),
    sample_rate INTEGER,
    channels INTEGER,
    duration_seconds DOUBLE PRECISION,
    format TEXT,
    clipped_samples INTEGER NOT NULL DEFAULT 0,
    rms_dbfs DOUBLE PRECISION,
    validation_status TEXT NOT NULL CHECK (validation_status IN ('pending', 'valid', 'invalid')),
    validation_notes TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.projects (
    id TEXT PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    default_profile_id TEXT REFERENCES public.voice_profiles(id) ON DELETE SET NULL,
    default_language TEXT NOT NULL DEFAULT 'en' CHECK (default_language IN ('en', 'te')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.scripts (
    id TEXT PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    language TEXT NOT NULL CHECK (language IN ('en', 'te', 'mixed')),
    original_text TEXT NOT NULL,
    edited_text TEXT NOT NULL,
    rewrite_mode TEXT NOT NULL DEFAULT 'none',
    rewrite_notes TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.protect_script_original_text()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.original_text IS DISTINCT FROM OLD.original_text THEN
        RAISE EXCEPTION 'original_text is immutable and cannot be modified after creation';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_scripts_protect_original_text ON public.scripts;
CREATE TRIGGER trg_scripts_protect_original_text
    BEFORE UPDATE ON public.scripts
    FOR EACH ROW
    EXECUTE FUNCTION public.protect_script_original_text();

CREATE TABLE IF NOT EXISTS public.generation_jobs (
    id TEXT PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    script_id TEXT NOT NULL REFERENCES public.scripts(id) ON DELETE CASCADE,
    profile_id TEXT NOT NULL REFERENCES public.voice_profiles(id) ON DELETE RESTRICT,
    recording_id TEXT NOT NULL REFERENCES public.voice_profile_recordings(id) ON DELETE RESTRICT,
    language TEXT NOT NULL CHECK (language IN ('en', 'te')),
    text_source TEXT NOT NULL DEFAULT 'edited' CHECK (text_source IN ('original', 'edited')),
    chunk_max_chars INTEGER NOT NULL DEFAULT 2000 CHECK (chunk_max_chars BETWEEN 300 AND 2000),
    pause_ms INTEGER NOT NULL DEFAULT 350 CHECK (pause_ms BETWEEN 0 AND 3000),
    status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'partial_failed', 'failed', 'cancelled')),
    total_segments INTEGER NOT NULL DEFAULT 0,
    completed_segments INTEGER NOT NULL DEFAULT 0,
    failed_segments INTEGER NOT NULL DEFAULT 0,
    cancel_requested BOOLEAN NOT NULL DEFAULT FALSE,
    locked_by TEXT,
    lease_expires_at TIMESTAMPTZ,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.generation_segments (
    id TEXT PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    job_id TEXT NOT NULL REFERENCES public.generation_jobs(id) ON DELETE CASCADE,
    segment_index INTEGER NOT NULL,
    text_chunk TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'completed', 'failed', 'cancelled')),
    duration_seconds DOUBLE PRECISION,
    generation_time_seconds DOUBLE PRECISION,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (job_id, segment_index)
);

CREATE TABLE IF NOT EXISTS public.generated_audio (
    id TEXT PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    job_id TEXT NOT NULL UNIQUE REFERENCES public.generation_jobs(id) ON DELETE CASCADE,
    project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    profile_id TEXT NOT NULL REFERENCES public.voice_profiles(id) ON DELETE RESTRICT,
    storage_wav_path TEXT,
    storage_mp3_path TEXT,
    storage_srt_path TEXT,
    wav_size_bytes BIGINT,
    mp3_size_bytes BIGINT,
    duration_seconds DOUBLE PRECISION NOT NULL,
    sample_rate INTEGER NOT NULL,
    channels INTEGER NOT NULL,
    format TEXT NOT NULL,
    rms_dbfs DOUBLE PRECISION,
    peak_amplitude DOUBLE PRECISION,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.worker_heartbeats (
    worker_id TEXT PRIMARY KEY,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    engine_ready BOOLEAN NOT NULL DEFAULT FALSE,
    current_job_id TEXT,
    host_info JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.app_settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.app_settings (key, value, updated_at)
VALUES (
    'frozen_engine_config',
    '{
        "model": "SPRING_F5",
        "vocoder": "vocos",
        "device": "cpu",
        "cfg_strength": 2.0,
        "nfe_step": 32,
        "sway_sampling_coef": -1.0,
        "speed": 1.0,
        "ode_method": "euler",
        "use_ema": true,
        "sample_rate": 24000
    }'::jsonb,
    NOW()
)
ON CONFLICT (key) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_profiles_owner ON public.voice_profiles(owner_id);
CREATE INDEX IF NOT EXISTS idx_recordings_owner_profile ON public.voice_profile_recordings(owner_id, profile_id, is_active);
CREATE INDEX IF NOT EXISTS idx_projects_owner ON public.projects(owner_id);
CREATE INDEX IF NOT EXISTS idx_scripts_owner_project ON public.scripts(owner_id, project_id);
CREATE INDEX IF NOT EXISTS idx_jobs_owner_status ON public.generation_jobs(owner_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_jobs_queue ON public.generation_jobs(status, created_at) WHERE status IN ('queued', 'running');
CREATE INDEX IF NOT EXISTS idx_segments_job ON public.generation_segments(job_id, segment_index);
CREATE INDEX IF NOT EXISTS idx_generated_audio_owner ON public.generated_audio(owner_id, project_id);
