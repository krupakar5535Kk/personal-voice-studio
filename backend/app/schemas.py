"""Pydantic request and response schemas for the Personal Voice Studio REST API."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: Literal["ok"]
    database: Literal["ok"]
    engine_ready: bool
    engine_status: str
    worker_alive: bool


class EngineStatusResponse(BaseModel):
    ready: bool
    status: str
    error_message: str | None = None
    load_duration_seconds: float | None = None
    frozen_config: dict[str, Any]


class VoiceProfileCreate(BaseModel):
    display_name: str = Field(..., min_length=1, max_length=120)
    description: str = Field(default="", max_length=1000)
    owner_label: str = Field(..., min_length=1, max_length=120)
    consent_confirmed: bool
    supported_languages: list[Literal["en", "te"]] = Field(default_factory=lambda: ["en", "te"])


class VoiceProfileUpdate(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    owner_label: str | None = Field(default=None, min_length=1, max_length=120)
    consent_confirmed: bool | None = None
    supported_languages: list[Literal["en", "te"]] | None = None


class VoiceRecordingOut(BaseModel):
    id: str
    profile_id: str
    original_filename: str
    original_sha256: str
    processed_sha256: str | None
    reference_transcript: str
    language: Literal["en", "te"]
    sample_rate: int | None
    channels: int | None
    duration_seconds: float | None
    format: str | None
    clipped_samples: int
    rms_dbfs: float | None
    validation_status: str
    validation_notes: str
    is_active: bool
    created_at: str
    updated_at: str


class VoiceProfileOut(BaseModel):
    id: str
    display_name: str
    description: str
    owner_label: str
    consent_confirmed: bool
    consent_confirmed_at: str | None
    active_recording_id: str | None
    supported_languages: list[str]
    inference_config: dict[str, Any]
    status: str
    created_at: str
    updated_at: str
    recordings: list[VoiceRecordingOut] = Field(default_factory=list)


class TranscriptUpdateRequest(BaseModel):
    reference_transcript: str = Field(..., min_length=1, max_length=5000)
    recording_id: str | None = None


class ProfileValidationResponse(BaseModel):
    profile_id: str
    ready_for_generation: bool
    reasons: list[str]
    active_recording_id: str | None = None


class ProjectCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=160)
    description: str = Field(default="", max_length=2000)
    default_profile_id: str | None = None
    default_language: Literal["en", "te"] = "en"


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=2000)
    default_profile_id: str | None = None
    default_language: Literal["en", "te"] | None = None


class ProjectOut(BaseModel):
    id: str
    name: str
    description: str
    default_profile_id: str | None
    default_language: str
    status: str
    created_at: str
    updated_at: str


class ScriptCreate(BaseModel):
    project_id: str
    title: str = Field(..., min_length=1, max_length=200)
    language: Literal["en", "te", "mixed"] = "en"
    original_text: str = Field(..., min_length=1, max_length=100000)
    edited_text: str | None = Field(default=None, max_length=100000)


class ScriptUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    language: Literal["en", "te", "mixed"] | None = None
    edited_text: str | None = Field(default=None, min_length=1, max_length=100000)


class ScriptCleanupRequest(BaseModel):
    mode: Literal["cleanup", "natural_punctuation"] = "cleanup"
    source: Literal["original", "edited"] = "edited"
    apply_to_edited: bool = False


class ScriptCleanupResponse(BaseModel):
    script_id: str
    mode: str
    preview_text: str
    notes: str
    applied: bool


class ScriptOut(BaseModel):
    id: str
    project_id: str
    title: str
    language: str
    original_text: str
    edited_text: str
    rewrite_mode: str
    rewrite_notes: str
    created_at: str
    updated_at: str


class JobCreateRequest(BaseModel):
    project_id: str
    script_id: str
    profile_id: str
    language: Literal["en", "te"]
    text_source: Literal["original", "edited"] = "edited"
    chunk_max_chars: int = Field(default=2000, ge=300, le=2000)
    pause_ms: int = Field(default=350, ge=0, le=3000)


class GenerationSegmentOut(BaseModel):
    id: str
    job_id: str
    segment_index: int
    text_chunk: str
    status: str
    duration_seconds: float | None
    generation_time_seconds: float | None
    attempt_count: int
    error_message: str | None
    updated_at: str


class GeneratedAudioOut(BaseModel):
    id: str
    job_id: str
    project_id: str
    profile_id: str
    duration_seconds: float
    sample_rate: int
    channels: int
    format: str
    rms_dbfs: float | None
    peak_amplitude: float | None
    created_at: str


class GenerationJobOut(BaseModel):
    id: str
    project_id: str
    script_id: str
    profile_id: str
    recording_id: str
    language: str
    text_source: str
    chunk_max_chars: int
    pause_ms: int
    status: str
    total_segments: int
    completed_segments: int
    failed_segments: int
    progress_percent: float
    cancel_requested: bool
    error_message: str | None
    created_at: str
    started_at: str | None
    completed_at: str | None
    updated_at: str
    generated_audio: GeneratedAudioOut | None = None
