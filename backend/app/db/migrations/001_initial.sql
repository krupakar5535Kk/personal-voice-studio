-- Personal Voice Studio Initial SQLite Schema (Migration 001)
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS voice_profiles (
    id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    owner_label TEXT NOT NULL,
    consent_confirmed INTEGER NOT NULL CHECK (consent_confirmed IN (0, 1)),
    consent_confirmed_at TEXT,
    active_recording_id TEXT,
    supported_languages TEXT NOT NULL DEFAULT '["en","te"]',
    inference_config TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'active', 'processing', 'failed', 'archived')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS voice_profile_recordings (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL,
    original_filename TEXT NOT NULL,
    original_path TEXT NOT NULL,
    original_sha256 TEXT NOT NULL,
    processed_wav_path TEXT,
    processed_sha256 TEXT,
    reference_transcript TEXT NOT NULL DEFAULT '',
    language TEXT NOT NULL CHECK (language IN ('en', 'te')),
    sample_rate INTEGER,
    channels INTEGER,
    duration_seconds REAL,
    format TEXT,
    clipped_samples INTEGER DEFAULT 0,
    rms_dbfs REAL,
    validation_status TEXT NOT NULL CHECK (validation_status IN ('pending', 'valid', 'invalid')),
    validation_notes TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (profile_id) REFERENCES voice_profiles(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    default_profile_id TEXT,
    default_language TEXT NOT NULL DEFAULT 'en' CHECK (default_language IN ('en', 'te')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (default_profile_id) REFERENCES voice_profiles(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS scripts (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    title TEXT NOT NULL,
    language TEXT NOT NULL CHECK (language IN ('en', 'te', 'mixed')),
    original_text TEXT NOT NULL,
    edited_text TEXT NOT NULL,
    rewrite_mode TEXT NOT NULL DEFAULT 'none',
    rewrite_notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS generation_jobs (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    script_id TEXT NOT NULL,
    profile_id TEXT NOT NULL,
    recording_id TEXT NOT NULL,
    language TEXT NOT NULL CHECK (language IN ('en', 'te')),
    text_source TEXT NOT NULL DEFAULT 'edited' CHECK (text_source IN ('original', 'edited')),
    chunk_max_chars INTEGER NOT NULL DEFAULT 135,
    pause_ms INTEGER NOT NULL DEFAULT 350,
    status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'partial_failed', 'failed', 'cancelled')),
    total_segments INTEGER NOT NULL DEFAULT 0,
    completed_segments INTEGER NOT NULL DEFAULT 0,
    failed_segments INTEGER NOT NULL DEFAULT 0,
    cancel_requested INTEGER NOT NULL DEFAULT 0 CHECK (cancel_requested IN (0, 1)),
    error_message TEXT,
    created_at TEXT NOT NULL,
    started_at TEXT,
    completed_at TEXT,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    FOREIGN KEY (script_id) REFERENCES scripts(id) ON DELETE CASCADE,
    FOREIGN KEY (profile_id) REFERENCES voice_profiles(id) ON DELETE RESTRICT,
    FOREIGN KEY (recording_id) REFERENCES voice_profile_recordings(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS generation_segments (
    id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL,
    segment_index INTEGER NOT NULL,
    text_chunk TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'completed', 'failed', 'cancelled')),
    audio_path TEXT,
    duration_seconds REAL,
    generation_time_seconds REAL,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (job_id, segment_index),
    FOREIGN KEY (job_id) REFERENCES generation_jobs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS generated_audio (
    id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL UNIQUE,
    project_id TEXT NOT NULL,
    profile_id TEXT NOT NULL,
    wav_path TEXT NOT NULL,
    mp3_path TEXT,
    srt_path TEXT,
    duration_seconds REAL NOT NULL,
    sample_rate INTEGER NOT NULL,
    channels INTEGER NOT NULL,
    format TEXT NOT NULL,
    rms_dbfs REAL,
    peak_amplitude REAL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (job_id) REFERENCES generation_jobs(id) ON DELETE CASCADE,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    FOREIGN KEY (profile_id) REFERENCES voice_profiles(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_recordings_profile ON voice_profile_recordings(profile_id, is_active);
CREATE INDEX IF NOT EXISTS idx_scripts_project ON scripts(project_id);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON generation_jobs(status, created_at);
CREATE INDEX IF NOT EXISTS idx_jobs_project ON generation_jobs(project_id);
CREATE INDEX IF NOT EXISTS idx_segments_job ON generation_segments(job_id, segment_index);
CREATE INDEX IF NOT EXISTS idx_generated_audio_project ON generated_audio(project_id);
