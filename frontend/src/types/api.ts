/**
 * Strict TypeScript models matching the Stage 8 FastAPI Pydantic schemas
 * in `backend/app/schemas.py` and `backend/app/routers/*`.
 */

export type TtsLanguage = "en" | "te";
export type ScriptLanguage = "en" | "te" | "mixed";
export type TextSource = "original" | "edited";
export type CleanupMode = "cleanup" | "natural_punctuation";

export interface HealthResponse {
  status: "ok";
  database: "ok" | string;
  engine_ready: boolean;
  engine_status: string;
  worker_alive: boolean;
  worker_last_seen_at?: string | null;
  worker_current_job_id?: string | null;
}

export interface FrozenConfig {
  model_name: string;
  model_repo_id: string;
  model_revision: string;
  source_commit: string;
  vocoder_name: string;
  vocoder_repo_id: string;
  vocoder_revision: string;
  device: string;
  cfg_strength: number;
  nfe_step: number;
  sway_sampling_coef: number;
  speed: number;
  ode_method: string;
  use_ema: boolean;
  mel_spec_type: string;
  sample_rate: number;
  channels: number;
  subtype: string;
  supported_languages: string[];
  [key: string]: unknown;
}

export interface EngineStatusResponse {
  ready: boolean;
  status: string;
  error_message: string | null;
  load_duration_seconds: number | null;
  frozen_config: FrozenConfig;
}

export interface LanguageDescriptor {
  code: TtsLanguage;
  name: string;
  script: string;
}

export interface LanguagesResponse {
  languages: LanguageDescriptor[];
  mixed_script_supported: boolean;
  explicit_language_required_for_tts: boolean;
}

export interface VoiceRecordingOut {
  id: string;
  profile_id: string;
  original_filename: string;
  original_sha256: string;
  processed_sha256: string | null;
  reference_transcript: string;
  language: TtsLanguage;
  sample_rate: number | null;
  channels: number | null;
  duration_seconds: number | null;
  format: string | null;
  clipped_samples: number;
  rms_dbfs: number | null;
  validation_status: string;
  validation_notes: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface VoiceProfileOut {
  id: string;
  display_name: string;
  description: string;
  owner_label: string;
  consent_confirmed: boolean;
  consent_confirmed_at: string | null;
  active_recording_id: string | null;
  supported_languages: TtsLanguage[] | string[];
  inference_config: Record<string, unknown>;
  status: "pending" | "active" | "processing" | "failed" | "archived" | string;
  created_at: string;
  updated_at: string;
  recordings: VoiceRecordingOut[];
}

export interface VoiceProfileCreate {
  display_name: string;
  description?: string;
  owner_label: string;
  consent_confirmed: boolean;
  supported_languages?: TtsLanguage[];
}

export interface VoiceProfileUpdate {
  display_name?: string;
  description?: string;
  owner_label?: string;
  consent_confirmed?: boolean;
  supported_languages?: TtsLanguage[];
}

export interface TranscriptUpdateRequest {
  reference_transcript: string;
  recording_id?: string | null;
}

export interface ProfileValidationResponse {
  profile_id: string;
  ready_for_generation: boolean;
  reasons: string[];
  active_recording_id: string | null;
}

export interface ProjectCreate {
  name: string;
  description?: string;
  default_profile_id?: string | null;
  default_language?: TtsLanguage;
}

export interface ProjectUpdate {
  name?: string;
  description?: string;
  default_profile_id?: string | null;
  default_language?: TtsLanguage;
}

export interface ProjectOut {
  id: string;
  name: string;
  description: string;
  default_profile_id: string | null;
  default_language: TtsLanguage | string;
  status: "active" | "archived" | string;
  created_at: string;
  updated_at: string;
}

export interface ScriptCreate {
  project_id: string;
  title: string;
  language?: ScriptLanguage;
  original_text: string;
  edited_text?: string | null;
}

export interface ScriptUpdate {
  title?: string;
  language?: ScriptLanguage;
  edited_text?: string;
}

export interface ScriptCleanupRequest {
  mode?: CleanupMode;
  source?: TextSource;
  apply_to_edited?: boolean;
}

export interface ScriptCleanupResponse {
  script_id: string;
  mode: string;
  preview_text: string;
  notes: string;
  applied: boolean;
}

export interface ScriptOut {
  id: string;
  project_id: string;
  title: string;
  language: ScriptLanguage | string;
  original_text: string;
  edited_text: string;
  rewrite_mode: string;
  rewrite_notes: string;
  created_at: string;
  updated_at: string;
}

export interface JobCreateRequest {
  project_id: string;
  script_id: string;
  profile_id: string;
  language: TtsLanguage;
  text_source?: TextSource;
  chunk_max_chars?: number;
  pause_ms?: number;
}

export interface GenerationSegmentOut {
  id: string;
  job_id: string;
  segment_index: number;
  text_chunk: string;
  status: "pending" | "running" | "completed" | "failed" | "cancelled" | string;
  duration_seconds: number | null;
  generation_time_seconds: number | null;
  attempt_count: number;
  error_message: string | null;
  updated_at: string;
}

export interface GeneratedAudioOut {
  id: string;
  job_id: string;
  project_id: string;
  profile_id: string;
  duration_seconds: number;
  sample_rate: number;
  channels: number;
  format: string;
  rms_dbfs: number | null;
  peak_amplitude: number | null;
  storage_wav_path?: string | null;
  storage_mp3_path?: string | null;
  storage_srt_path?: string | null;
  wav_size_bytes?: number | null;
  mp3_size_bytes?: number | null;
  created_at: string;
}

export interface GenerationJobOut {
  id: string;
  project_id: string;
  script_id: string;
  profile_id: string;
  recording_id: string;
  language: TtsLanguage | string;
  text_source: TextSource | string;
  chunk_max_chars: number;
  pause_ms: number;
  status: "queued" | "claimed" | "processing" | "running" | "completed" | "partial_failed" | "failed" | "cancelled" | string;
  total_segments: number;
  completed_segments: number;
  failed_segments: number;
  progress_percent: number;
  cancel_requested: boolean;
  error_message: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  updated_at: string;
  generated_audio: GeneratedAudioOut | null;
}

export interface JobProgressResponse {
  job_id: string;
  status: string;
  total_segments: number;
  completed_segments: number;
  failed_segments: number;
  progress_percent: number;
  error_message: string | null;
}
