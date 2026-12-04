import type {
  EngineStatusResponse,
  FrozenConfig,
  GeneratedAudioOut,
  GenerationJobOut,
  GenerationSegmentOut,
  HealthResponse,
  JobCreateRequest,
  JobProgressResponse,
  LanguagesResponse,
  ProfileValidationResponse,
  ProjectCreate,
  ProjectOut,
  ProjectUpdate,
  ScriptCleanupRequest,
  ScriptCleanupResponse,
  ScriptCreate,
  ScriptOut,
  ScriptUpdate,
  TranscriptUpdateRequest,
  TtsLanguage,
  VoiceProfileCreate,
  VoiceProfileOut,
  VoiceProfileUpdate,
  VoiceRecordingOut,
} from "@/types/api";
import { cleanScriptText, chunkScriptText } from "./chunker.ts";
import { validateTtsLanguageInput } from "./format.ts";
import { getSupabaseClient } from "./supabaseClient.ts";

export const MAX_CLOUD_UPLOAD_BYTES = 45 * 1024 * 1024; // 47,185,920 bytes (45 MiB)
const SIGNED_URL_EXPIRY_SECONDS = 300;
const WORKER_FRESH_MS = 45_000;
const WORKER_RECONNECT_MS = 120_000;

export const CLOUD_FROZEN_CONFIG: FrozenConfig = {
  model_name: "SPRING_F5",
  model_repo_id: "SPRINGLab/SPRING_F5",
  model_revision: "Stage 7F Frozen",
  source_commit: "Stage 7F Frozen",
  vocoder_name: "vocos",
  vocoder_repo_id: "charactr/vocos-mel-24khz",
  vocoder_revision: "Stage 7F Frozen",
  device: "cpu",
  cfg_strength: 2.0,
  nfe_step: 16,
  sway_sampling_coef: -1.0,
  speed: 1.0,
  ode_method: "euler",
  use_ema: true,
  mel_spec_type: "vocos",
  sample_rate: 24000,
  channels: 1,
  subtype: "PCM_16",
  supported_languages: ["en", "te"],
};

export class CloudApiError extends Error {
  readonly status: number;
  readonly detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "CloudApiError";
    this.status = status;
    this.detail = detail;
  }
}

function makeId(prefix: string): string {
  const raw =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "")
      : `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 10)}`;
  return `${prefix}_${raw.slice(0, 12)}`;
}

export function sanitizeStorageFilename(filename: string): string {
  const base = (filename || "recording.wav").split(/[/\\]/).pop() || "recording.wav";
  let safe = base.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/\.{2,}/g, ".");
  safe = safe.replace(/^[._]+/, "");
  if (!safe) safe = "recording.wav";
  return safe.slice(0, 120);
}

export function buildOwnerStoragePath(ownerId: string, profileId: string, filename: string): string {
  const safeName = sanitizeStorageFilename(filename);
  const path = `${ownerId}/${profileId}/${Date.now()}_${safeName}`;
  if (
    path.length > 512 ||
    path.includes("..") ||
    path.includes("//") ||
    path.includes("\\") ||
    path.includes("://") ||
    path.includes("?") ||
    path.includes("#")
  ) {
    throw new CloudApiError(400, "Invalid storage path generated.");
  }
  return path;
}

export function validateCloudAudioFile(file: File): void {
  if (!file) {
    throw new CloudApiError(400, "Please choose an audio file to upload.");
  }
  if (file.size <= 0) {
    throw new CloudApiError(400, "Audio file is empty.");
  }
  if (file.size > MAX_CLOUD_UPLOAD_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    throw new CloudApiError(
      413,
      `Audio file is ${sizeMb} MiB, which exceeds the 45 MiB cloud storage limit.`,
    );
  }
}

async function computeFileSha256(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function probeAudioDuration(file: File): Promise<number | null> {
  if (typeof document === "undefined" || typeof URL === "undefined") {
    return null;
  }
  return new Promise((resolve) => {
    const audio = document.createElement("audio");
    const objectUrl = URL.createObjectURL(file);
    const cleanup = () => {
      URL.revokeObjectURL(objectUrl);
      audio.remove();
    };
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      const d = Number.isFinite(audio.duration) ? audio.duration : null;
      cleanup();
      resolve(d);
    };
    audio.onerror = () => {
      cleanup();
      resolve(null);
    };
    audio.src = objectUrl;
  });
}

async function requireUserId(): Promise<string> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    throw new CloudApiError(401, "Your session has expired. Please sign in again.");
  }
  return data.user.id;
}

function throwIfError(error: { message: string } | null, status = 400): void {
  if (!error) return;
  throw new CloudApiError(status, error.message || "Cloud request failed.");
}

function mapRecording(row: Record<string, unknown>): VoiceRecordingOut {
  return {
    id: String(row.id),
    profile_id: String(row.profile_id),
    original_filename: String(row.original_filename || ""),
    original_sha256: String(row.original_sha256 || ""),
    processed_sha256: (row.processed_sha256 as string | null) ?? null,
    reference_transcript: String(row.reference_transcript || ""),
    language: ((row.language as TtsLanguage) || "en") as TtsLanguage,
    sample_rate: (row.sample_rate as number | null) ?? null,
    channels: (row.channels as number | null) ?? null,
    duration_seconds: (row.duration_seconds as number | null) ?? null,
    format: (row.format as string | null) ?? null,
    clipped_samples: Number(row.clipped_samples || 0),
    rms_dbfs: (row.rms_dbfs as number | null) ?? null,
    validation_status: String(row.validation_status || "pending"),
    validation_notes: String(row.validation_notes || ""),
    is_active: Boolean(row.is_active),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at || row.created_at),
  };
}

function mapProfile(
  row: Record<string, unknown>,
  recordings: VoiceRecordingOut[] = [],
): VoiceProfileOut {
  return {
    id: String(row.id),
    display_name: String(row.display_name),
    description: String(row.description || ""),
    owner_label: String(row.owner_label || "Owner"),
    consent_confirmed: Boolean(row.consent_confirmed),
    consent_confirmed_at: (row.consent_confirmed_at as string | null) ?? null,
    active_recording_id: (row.active_recording_id as string | null) ?? null,
    supported_languages: Array.isArray(row.supported_languages)
      ? (row.supported_languages as string[])
      : ["en", "te"],
    inference_config: (row.inference_config as Record<string, unknown>) || {},
    status: String(row.status || "active"),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    recordings,
  };
}

function mapGeneratedAudio(row: Record<string, unknown>): GeneratedAudioOut {
  return {
    id: String(row.id),
    job_id: String(row.job_id),
    project_id: String(row.project_id),
    profile_id: String(row.profile_id),
    duration_seconds: Number(row.duration_seconds || 0),
    sample_rate: Number(row.sample_rate || 24000),
    channels: Number(row.channels || 1),
    format: String(row.format || "wav"),
    rms_dbfs: (row.rms_dbfs as number | null) ?? null,
    peak_amplitude: (row.peak_amplitude as number | null) ?? null,
    storage_wav_path: (row.storage_wav_path as string | null) ?? null,
    storage_mp3_path: (row.storage_mp3_path as string | null) ?? null,
    storage_srt_path: (row.storage_srt_path as string | null) ?? null,
    wav_size_bytes: (row.wav_size_bytes as number | null) ?? null,
    mp3_size_bytes: (row.mp3_size_bytes as number | null) ?? null,
    created_at: String(row.created_at),
  };
}

function mapSegment(row: Record<string, unknown>): GenerationSegmentOut {
  return {
    id: String(row.id),
    job_id: String(row.job_id),
    segment_index: Number(row.segment_index),
    text_chunk: String(row.text_chunk),
    status: String(row.status),
    duration_seconds: (row.duration_seconds as number | null) ?? null,
    generation_time_seconds: (row.generation_time_seconds as number | null) ?? null,
    attempt_count: Number(row.attempt_count || 0),
    error_message: (row.error_message as string | null) ?? null,
    updated_at: String(row.updated_at),
  };
}

function mapJob(
  row: Record<string, unknown>,
  audioByJobId: Map<string, GeneratedAudioOut>,
): GenerationJobOut {
  const id = String(row.id);
  const total = Number(row.total_segments || 0);
  const completed = Number(row.completed_segments || 0);
  const failed = Number(row.failed_segments || 0);
  const progressPercent = total > 0 ? Math.round((completed / total) * 1000) / 10 : 0;

  return {
    id,
    project_id: String(row.project_id),
    script_id: String(row.script_id),
    profile_id: String(row.profile_id),
    recording_id: String(row.recording_id),
    language: String(row.language || "en"),
    text_source: String(row.text_source || "edited"),
    chunk_max_chars: Number(row.chunk_max_chars || 2000),
    pause_ms: Number(row.pause_ms || 450),
    status: String(row.status),
    total_segments: total,
    completed_segments: completed,
    failed_segments: failed,
    progress_percent: progressPercent,
    cancel_requested: Boolean(row.cancel_requested),
    error_message: (row.error_message as string | null) ?? null,
    created_at: String(row.created_at),
    started_at: (row.started_at as string | null) ?? null,
    completed_at: (row.completed_at as string | null) ?? null,
    updated_at: String(row.updated_at),
    generated_audio: audioByJobId.get(id) ?? null,
  };
}

export async function cloudGetLatestWorkerHeartbeat(): Promise<{
  workerAlive: boolean;
  engineReady: boolean;
  status: "ready" | "processing" | "initializing" | "reconnecting" | "offline" | "error";
  currentJobId: string | null;
  lastSeenAt: string | null;
  workerId: string | null;
}> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("worker_heartbeats")
    .select("worker_id, last_seen_at, engine_ready, current_job_id, host_info")
    .order("last_seen_at", { ascending: false })
    .limit(1);

  if (error || !data || data.length === 0) {
    return {
      workerAlive: false,
      engineReady: false,
      status: "offline",
      currentJobId: null,
      lastSeenAt: null,
      workerId: null,
    };
  }

  const row = data[0];
  const lastSeenAt = String(row.last_seen_at || "");
  const lastSeenMs = Date.parse(lastSeenAt);
  const ageMs = Number.isFinite(lastSeenMs) ? Math.max(0, Date.now() - lastSeenMs) : Infinity;
  const hostInfo = (row.host_info as Record<string, unknown> | null) || {};
  const hostStatus = String(hostInfo.status || "").toLowerCase();
  const currentJobId = (row.current_job_id as string | null) ?? null;

  let status: "ready" | "processing" | "initializing" | "reconnecting" | "offline" | "error";
  if (hostStatus === "stopped" || ageMs > WORKER_RECONNECT_MS) {
    status = "offline";
  } else if (hostStatus === "error") {
    status = "error";
  } else if (ageMs > WORKER_FRESH_MS) {
    status = "reconnecting";
  } else if (!row.engine_ready) {
    status = "initializing";
  } else if (currentJobId) {
    status = "processing";
  } else {
    status = "ready";
  }

  return {
    workerAlive: status !== "offline" && status !== "error",
    engineReady: status === "ready" || status === "processing",
    status,
    currentJobId,
    lastSeenAt: lastSeenAt || null,
    workerId: String(row.worker_id || ""),
  };
}

export async function cloudGetHealth(): Promise<HealthResponse> {
  await requireUserId();
  const hb = await cloudGetLatestWorkerHeartbeat();
  return {
    status: "ok",
    database: "ok",
    engine_ready: hb.engineReady,
    engine_status: hb.status,
    worker_alive: hb.workerAlive,
    worker_last_seen_at: hb.lastSeenAt,
    worker_current_job_id: hb.currentJobId,
  };
}

export async function cloudGetEngineStatus(): Promise<EngineStatusResponse> {
  await requireUserId();
  const hb = await cloudGetLatestWorkerHeartbeat();
  let errorMessage: string | null = null;
  if (hb.status === "offline") {
    errorMessage = "Mac worker heartbeat is offline. Cloud jobs queue safely and start when your Mac worker is running.";
  } else if (hb.status === "reconnecting") {
    errorMessage = "Mac worker heartbeat is briefly delayed; attempting automatic reconnection.";
  } else if (hb.status === "error") {
    errorMessage = "Mac worker reported an initialization or engine error.";
  }
  return {
    ready: hb.engineReady,
    status: hb.status,
    error_message: errorMessage,
    load_duration_seconds: null,
    frozen_config: CLOUD_FROZEN_CONFIG,
  };
}

export async function cloudGetLanguages(): Promise<LanguagesResponse> {
  return {
    languages: [
      { code: "en", name: "English", script: "Latin" },
      { code: "te", name: "Telugu", script: "Telugu" },
    ],
    mixed_script_supported: true,
    explicit_language_required_for_tts: true,
  };
}

export async function cloudListProfiles(includeArchived = false): Promise<VoiceProfileOut[]> {
  await requireUserId();
  const supabase = getSupabaseClient();

  let profileQuery = supabase
    .from("voice_profiles")
    .select("*")
    .order("created_at", { ascending: false });
  if (!includeArchived) {
    profileQuery = profileQuery.neq("status", "archived");
  }

  const [profilesRes, recordingsRes] = await Promise.all([
    profileQuery,
    supabase.from("voice_profile_recordings").select("*").order("created_at", { ascending: false }),
  ]);

  throwIfError(profilesRes.error);
  throwIfError(recordingsRes.error);

  const recsByProfile = new Map<string, VoiceRecordingOut[]>();
  for (const row of recordingsRes.data || []) {
    const rec = mapRecording(row);
    const list = recsByProfile.get(rec.profile_id) || [];
    list.push(rec);
    recsByProfile.set(rec.profile_id, list);
  }

  return (profilesRes.data || []).map((p) =>
    mapProfile(p, recsByProfile.get(String(p.id)) || []),
  );
}

export async function cloudGetProfile(profileId: string): Promise<VoiceProfileOut> {
  const list = await cloudListProfiles(true);
  const found = list.find((p) => p.id === profileId);
  if (!found) {
    throw new CloudApiError(404, "Voice profile not found.");
  }
  return found;
}

export async function cloudCreateProfile(payload: VoiceProfileCreate): Promise<VoiceProfileOut> {
  if (!payload.consent_confirmed) {
    throw new CloudApiError(
      422,
      "Explicit voice-owner consent confirmation is required to create a voice profile.",
    );
  }
  const ownerId = await requireUserId();
  const supabase = getSupabaseClient();
  const id = makeId("vp");

  const { data, error } = await supabase
    .from("voice_profiles")
    .insert({
      id,
      owner_id: ownerId,
      display_name: payload.display_name.trim(),
      description: (payload.description || "").trim(),
      owner_label: (payload.owner_label || "Owner").trim(),
      consent_confirmed: true,
      consent_confirmed_at: new Date().toISOString(),
      supported_languages: payload.supported_languages || ["en", "te"],
      status: "active",
    })
    .select("*")
    .single();

  throwIfError(error);
  return mapProfile(data as Record<string, unknown>, []);
}

export async function cloudUpdateProfile(
  profileId: string,
  payload: VoiceProfileUpdate,
): Promise<VoiceProfileOut> {
  await requireUserId();
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("voice_profiles").update(payload).eq("id", profileId);
  throwIfError(error);
  return cloudGetProfile(profileId);
}

export async function cloudArchiveProfile(profileId: string): Promise<VoiceProfileOut> {
  await requireUserId();
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("voice_profiles")
    .update({ status: "archived" })
    .eq("id", profileId);
  throwIfError(error);
  return cloudGetProfile(profileId);
}

export async function cloudActivateProfileRecording(
  profileId: string,
  recordingId: string,
): Promise<VoiceProfileOut> {
  await requireUserId();
  const supabase = getSupabaseClient();

  await supabase
    .from("voice_profile_recordings")
    .update({ is_active: false })
    .eq("profile_id", profileId);

  const { error: recErr } = await supabase
    .from("voice_profile_recordings")
    .update({ is_active: true })
    .eq("id", recordingId)
    .eq("profile_id", profileId);
  throwIfError(recErr);

  const { error: profErr } = await supabase
    .from("voice_profiles")
    .update({ active_recording_id: recordingId })
    .eq("id", profileId);
  throwIfError(profErr);

  return cloudGetProfile(profileId);
}

export async function cloudValidateProfile(profileId: string): Promise<ProfileValidationResponse> {
  const profile = await cloudGetProfile(profileId);
  const reasons: string[] = [];
  if (!profile.consent_confirmed) {
    reasons.push("Voice-owner consent is not confirmed.");
  }
  const activeRec =
    profile.recordings.find((r) => r.id === profile.active_recording_id) ||
    profile.recordings.find((r) => r.is_active);
  if (!activeRec) {
    reasons.push("No active reference recording uploaded.");
  } else {
    if (!activeRec.reference_transcript.trim()) {
      reasons.push("Active recording is missing a reference transcript.");
    }
    if (activeRec.validation_status === "invalid") {
      reasons.push("Active recording failed validation.");
    }
  }
  return {
    profile_id: profile.id,
    ready_for_generation: reasons.length === 0,
    reasons,
    active_recording_id: activeRec ? activeRec.id : null,
  };
}

export async function cloudUpdateProfileTranscript(
  profileId: string,
  payload: TranscriptUpdateRequest,
): Promise<VoiceProfileOut> {
  await requireUserId();
  const supabase = getSupabaseClient();
  const profile = await cloudGetProfile(profileId);
  const targetRecId = payload.recording_id || profile.active_recording_id;
  if (!targetRecId) {
    throw new CloudApiError(404, "No recording found to update transcript.");
  }
  const { error } = await supabase
    .from("voice_profile_recordings")
    .update({ reference_transcript: payload.reference_transcript.trim() })
    .eq("id", targetRecId)
    .eq("profile_id", profileId);
  throwIfError(error);
  return cloudGetProfile(profileId);
}

export async function cloudUploadProfileRecording(
  profileId: string,
  params: {
    file: File;
    language: TtsLanguage;
    referenceTranscript: string;
    onProgress?: (percent: number) => void;
  },
): Promise<VoiceProfileOut> {
  validateCloudAudioFile(params.file);
  if (!params.referenceTranscript.trim()) {
    throw new CloudApiError(422, "Reference transcript is required.");
  }

  const ownerId = await requireUserId();
  const supabase = getSupabaseClient();
  const recId = makeId("rec");
  const storagePath = buildOwnerStoragePath(ownerId, profileId, params.file.name);
  const sha256 = await computeFileSha256(params.file);
  const probedDuration = await probeAudioDuration(params.file);

  if (probedDuration !== null && (probedDuration < 2.0 || probedDuration > 120.0)) {
    throw new CloudApiError(
      422,
      `Reference recording duration is ${probedDuration.toFixed(1)}s. Keep it between 2s and 120s.`,
    );
  }

  params.onProgress?.(20);

  const { error: uploadError } = await supabase.storage
    .from("voice-references")
    .upload(storagePath, params.file, {
      upsert: false,
      contentType: params.file.type || "audio/wav",
    });

  if (uploadError) {
    throw new CloudApiError(400, `Storage upload failed: ${uploadError.message}`);
  }

  params.onProgress?.(75);

  await supabase
    .from("voice_profile_recordings")
    .update({ is_active: false })
    .eq("profile_id", profileId);

  const ext = (params.file.name.split(".").pop() || "wav").toLowerCase().slice(0, 10);
  const { error: insertError } = await supabase.from("voice_profile_recordings").insert({
    id: recId,
    owner_id: ownerId,
    profile_id: profileId,
    original_filename: params.file.name,
    storage_original_path: storagePath,
    original_sha256: sha256,
    reference_transcript: params.referenceTranscript.trim(),
    language: params.language,
    duration_seconds: probedDuration,
    format: ext,
    clipped_samples: 0,
    validation_status: "valid",
    validation_notes: "Uploaded to private cloud storage; normalized on Mac worker.",
    is_active: true,
  });

  if (insertError) {
    await supabase.storage.from("voice-references").remove([storagePath]);
    throwIfError(insertError);
  }

  await supabase
    .from("voice_profiles")
    .update({ active_recording_id: recId })
    .eq("id", profileId);

  params.onProgress?.(100);
  return cloudGetProfile(profileId);
}

export async function cloudListProjects(includeArchived = false): Promise<ProjectOut[]> {
  await requireUserId();
  const supabase = getSupabaseClient();
  let query = supabase.from("projects").select("*").order("created_at", { ascending: false });
  if (!includeArchived) {
    query = query.neq("status", "archived");
  }
  const { data, error } = await query;
  throwIfError(error);
  return (data || []) as ProjectOut[];
}

export async function cloudGetProject(projectId: string): Promise<ProjectOut> {
  await requireUserId();
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("projects")
    .select("*")
    .eq("id", projectId)
    .single();
  throwIfError(error, 404);
  return data as ProjectOut;
}

export async function cloudCreateProject(payload: ProjectCreate): Promise<ProjectOut> {
  const ownerId = await requireUserId();
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("projects")
    .insert({
      id: makeId("prj"),
      owner_id: ownerId,
      name: payload.name.trim(),
      description: (payload.description || "").trim(),
      default_profile_id: payload.default_profile_id || null,
      default_language: payload.default_language || "en",
      status: "active",
    })
    .select("*")
    .single();
  throwIfError(error);
  return data as ProjectOut;
}

export async function cloudUpdateProject(
  projectId: string,
  payload: ProjectUpdate,
): Promise<ProjectOut> {
  await requireUserId();
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("projects")
    .update(payload)
    .eq("id", projectId)
    .select("*")
    .single();
  throwIfError(error);
  return data as ProjectOut;
}

export async function cloudArchiveProject(projectId: string): Promise<ProjectOut> {
  await requireUserId();
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("projects")
    .update({ status: "archived" })
    .eq("id", projectId)
    .select("*")
    .single();
  throwIfError(error);
  return data as ProjectOut;
}

export async function cloudListScripts(projectId?: string): Promise<ScriptOut[]> {
  await requireUserId();
  const supabase = getSupabaseClient();
  let query = supabase.from("scripts").select("*").order("created_at", { ascending: false });
  if (projectId) {
    query = query.eq("project_id", projectId);
  }
  const { data, error } = await query;
  throwIfError(error);
  return (data || []) as ScriptOut[];
}

export async function cloudGetScript(scriptId: string): Promise<ScriptOut> {
  await requireUserId();
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("scripts")
    .select("*")
    .eq("id", scriptId)
    .single();
  throwIfError(error, 404);
  return data as ScriptOut;
}

export async function cloudCreateScript(payload: ScriptCreate): Promise<ScriptOut> {
  const ownerId = await requireUserId();
  const supabase = getSupabaseClient();
  const original = payload.original_text;
  const edited =
    payload.edited_text !== undefined && payload.edited_text !== null
      ? payload.edited_text
      : original;

  const { data, error } = await supabase
    .from("scripts")
    .insert({
      id: makeId("scr"),
      owner_id: ownerId,
      project_id: payload.project_id,
      title: payload.title.trim(),
      language: payload.language || "en",
      original_text: original,
      edited_text: edited,
      rewrite_mode: "manual",
      rewrite_notes: "",
    })
    .select("*")
    .single();
  throwIfError(error);
  return data as ScriptOut;
}

export async function cloudUpdateScript(
  scriptId: string,
  payload: ScriptUpdate,
): Promise<ScriptOut> {
  await requireUserId();
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("scripts")
    .update(payload)
    .eq("id", scriptId)
    .select("*")
    .single();
  throwIfError(error);
  return data as ScriptOut;
}

export async function cloudCleanupScript(
  scriptId: string,
  payload: ScriptCleanupRequest,
): Promise<ScriptCleanupResponse> {
  const script = await cloudGetScript(scriptId);
  const mode = payload.mode || "cleanup";
  const sourceText =
    payload.source === "original" ? script.original_text : script.edited_text || script.original_text;
  const { cleaned_text, notes } = cleanScriptText(sourceText, mode);
  const applied = Boolean(payload.apply_to_edited);

  if (applied) {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from("scripts")
      .update({
        edited_text: cleaned_text,
        rewrite_mode: mode,
        rewrite_notes: notes,
      })
      .eq("id", scriptId);
    throwIfError(error);
  }

  return {
    script_id: scriptId,
    mode,
    preview_text: cleaned_text,
    notes,
    applied,
  };
}

export async function cloudDeleteScript(scriptId: string): Promise<void> {
  await requireUserId();
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("scripts").delete().eq("id", scriptId);
  throwIfError(error);
}

export async function cloudListJobs(projectId?: string): Promise<GenerationJobOut[]> {
  await requireUserId();
  const supabase = getSupabaseClient();

  let jobQuery = supabase
    .from("generation_jobs")
    .select("*")
    .order("created_at", { ascending: false });
  if (projectId) {
    jobQuery = jobQuery.eq("project_id", projectId);
  }

  const [jobsRes, audioRes] = await Promise.all([
    jobQuery,
    supabase.from("generated_audio").select("*"),
  ]);

  throwIfError(jobsRes.error);
  throwIfError(audioRes.error);

  const audioByJobId = new Map<string, GeneratedAudioOut>();
  for (const a of audioRes.data || []) {
    const mapped = mapGeneratedAudio(a);
    audioByJobId.set(mapped.job_id, mapped);
  }

  return (jobsRes.data || []).map((row) => mapJob(row, audioByJobId));
}

export async function cloudGetJob(jobId: string): Promise<GenerationJobOut> {
  await requireUserId();
  const supabase = getSupabaseClient();
  const [jobRes, audioRes] = await Promise.all([
    supabase.from("generation_jobs").select("*").eq("id", jobId).single(),
    supabase.from("generated_audio").select("*").eq("job_id", jobId).maybeSingle(),
  ]);

  throwIfError(jobRes.error, 404);
  const audioByJobId = new Map<string, GeneratedAudioOut>();
  if (audioRes.data) {
    const mapped = mapGeneratedAudio(audioRes.data);
    audioByJobId.set(mapped.job_id, mapped);
  }
  return mapJob(jobRes.data as Record<string, unknown>, audioByJobId);
}

export async function cloudGetJobProgress(jobId: string): Promise<JobProgressResponse> {
  await requireUserId();
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("generation_jobs")
    .select("id, status, total_segments, completed_segments, failed_segments, error_message")
    .eq("id", jobId)
    .single();
  throwIfError(error, 404);

  const row = data as Record<string, unknown>;
  const total = Number(row.total_segments || 0);
  const completed = Number(row.completed_segments || 0);

  return {
    job_id: String(row.id),
    status: String(row.status),
    total_segments: total,
    completed_segments: completed,
    failed_segments: Number(row.failed_segments || 0),
    progress_percent: total > 0 ? Math.round((completed / total) * 1000) / 10 : 0,
    error_message: (row.error_message as string | null) ?? null,
  };
}

export async function cloudListJobSegments(jobId: string): Promise<GenerationSegmentOut[]> {
  await requireUserId();
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("generation_segments")
    .select("*")
    .eq("job_id", jobId)
    .order("segment_index", { ascending: true });
  throwIfError(error);
  return (data || []).map((row) => mapSegment(row));
}

export async function cloudSubmitGenerationJob(payload: JobCreateRequest): Promise<GenerationJobOut> {
  await requireUserId();
  const supabase = getSupabaseClient();

  const [scriptRes, profileRes] = await Promise.all([
    supabase.from("scripts").select("original_text, edited_text").eq("id", payload.script_id).single(),
    supabase
      .from("voice_profiles")
      .select("active_recording_id")
      .eq("id", payload.profile_id)
      .single(),
  ]);

  throwIfError(scriptRes.error, 404);
  throwIfError(profileRes.error, 404);

  const recordingId = profileRes.data?.active_recording_id as string | null;
  if (!recordingId) {
    throw new CloudApiError(422, "Selected voice profile does not have an active reference recording.");
  }

  const textSource = payload.text_source || "edited";
  const rawText =
    textSource === "original"
      ? String(scriptRes.data?.original_text || "")
      : String(scriptRes.data?.edited_text || scriptRes.data?.original_text || "");

  const langCheck = validateTtsLanguageInput(rawText, payload.language);
  if (!langCheck.ok) {
    throw new CloudApiError(422, langCheck.error);
  }

  const chunkMaxChars = Math.min(2000, Math.max(300, payload.chunk_max_chars ?? 2000));
  const pauseMs = Math.min(3000, Math.max(0, payload.pause_ms ?? 450));
  const chunks = chunkScriptText(rawText, chunkMaxChars);

  const segments = chunks.map((textChunk, index) => ({
    id: makeId("seg"),
    segment_index: index,
    text_chunk: textChunk,
  }));

  const jobId = makeId("job");
  const { error: rpcError } = await supabase.rpc("submit_cloud_job", {
    p_job_id: jobId,
    p_project_id: payload.project_id,
    p_script_id: payload.script_id,
    p_profile_id: payload.profile_id,
    p_recording_id: recordingId,
    p_language: payload.language,
    p_text_source: textSource,
    p_chunk_max_chars: chunkMaxChars,
    p_pause_ms: pauseMs,
    p_segments: segments,
  });

  throwIfError(rpcError, 400);
  return cloudGetJob(jobId);
}

export async function cloudRetryFailedSections(jobId: string): Promise<GenerationJobOut> {
  await requireUserId();
  const supabase = getSupabaseClient();
  const { error } = await supabase.rpc("retry_cloud_job", { p_job_id: jobId });
  throwIfError(error);
  return cloudGetJob(jobId);
}

export async function cloudCancelJob(jobId: string): Promise<GenerationJobOut> {
  await requireUserId();
  const supabase = getSupabaseClient();
  const { error } = await supabase.rpc("cancel_cloud_job", { p_job_id: jobId });
  throwIfError(error);
  return cloudGetJob(jobId);
}

export async function cloudGetSignedOutputUrl(storagePath: string): Promise<string> {
  await requireUserId();
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.storage
    .from("generated-outputs")
    .createSignedUrl(storagePath, SIGNED_URL_EXPIRY_SECONDS);
  if (error || !data?.signedUrl) {
    throw new CloudApiError(400, error?.message || "Unable to create signed export URL.");
  }
  return data.signedUrl;
}

export async function cloudGetJobExportSignedUrl(
  jobId: string,
  format: "wav" | "mp3" | "srt",
): Promise<string> {
  const job = await cloudGetJob(jobId);
  const audio = job.generated_audio;
  if (!audio) {
    throw new CloudApiError(404, "No generated audio found for this job.");
  }
  const path =
    format === "wav"
      ? audio.storage_wav_path
      : format === "mp3"
        ? audio.storage_mp3_path
        : audio.storage_srt_path;

  if (!path) {
    throw new CloudApiError(
      404,
      format === "wav"
        ? "WAV exceeds the 45 MiB cloud storage cap and is archived locally on the Mac worker; use MP3 or SRT."
        : `${format.toUpperCase()} export is not available for this job.`,
    );
  }
  return cloudGetSignedOutputUrl(path);
}

export async function cloudDownloadExportWithProgress(
  jobId: string,
  format: "wav" | "mp3" | "srt",
  onProgress?: (percent: number | null, loadedBytes: number) => void,
): Promise<{ blob: Blob; filename: string }> {
  const signedUrl = await cloudGetJobExportSignedUrl(jobId, format);
  const response = await fetch(signedUrl);
  if (!response.ok) {
    throw new CloudApiError(response.status, `Download failed (${response.status}).`);
  }

  const totalBytesHeader = response.headers.get("content-length");
  const totalBytes = totalBytesHeader ? Number(totalBytesHeader) : 0;

  if (!response.body) {
    const blob = await response.blob();
    onProgress?.(100, blob.size);
    return { blob, filename: `${jobId}.${format}` };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.byteLength;
      if (totalBytes > 0) {
        onProgress?.(Math.min(100, Math.round((received / totalBytes) * 100)), received);
      } else {
        onProgress?.(null, received);
      }
    }
  }

  const blob = new Blob(chunks as BlobPart[]);
  onProgress?.(100, received);
  return { blob, filename: `${jobId}.${format}` };
}
