/**
 * Centralized, strictly-typed REST client for the Stage 8 FastAPI backend.
 * Covers all endpoints documented in PHASE_1_STAGE_8_API_REFERENCE.md.
 */

import type {
  EngineStatusResponse,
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
} from "@/types/api";
import { isCloudMode } from "./supabaseClient.ts";
import * as cloud from "./supabaseCloud.ts";

export const DEFAULT_API_BASE_URL = "http://127.0.0.1:8000";

function shouldUseCloud(baseUrl?: string): boolean {
  return !baseUrl && isCloudMode();
}

async function wrapCloud<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof cloud.CloudApiError) {
      throw new ApiError(err.status, err.detail, false);
    }
    throw err;
  }
}

function isLocalhostUrl(url: string): boolean {
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(url.trim());
}

function isLocalBrowserHost(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  return host === "localhost" || host === "127.0.0.1";
}

export function isBackendConfigured(): boolean {
  if (isCloudMode()) {
    return true;
  }
  const configured = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (configured) {
    if (!isLocalBrowserHost() && typeof window !== "undefined" && isLocalhostUrl(configured)) {
      return false;
    }
    return true;
  }
  return isLocalBrowserHost();
}

export function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (configured) {
    const normalized = configured.replace(/\/+$/, "");
    if (!isLocalBrowserHost() && typeof window !== "undefined" && isLocalhostUrl(normalized)) {
      return "";
    }
    return normalized;
  }
  return isLocalBrowserHost() ? DEFAULT_API_BASE_URL : "";
}

export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;
  readonly isNetworkError: boolean;

  constructor(status: number, detail: string, isNetworkError = false) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
    this.isNetworkError = isNetworkError;
  }
}

export function extractErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") {
    return fallback;
  }
  const record = payload as Record<string, unknown>;
  const detail = record.detail;
  if (typeof detail === "string" && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const messages = detail
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object") {
          const entry = item as Record<string, unknown>;
          const loc = Array.isArray(entry.loc) ? entry.loc.join(".") : "";
          const msg = typeof entry.msg === "string" ? entry.msg : JSON.stringify(entry);
          return loc ? `${loc}: ${msg}` : msg;
        }
        return String(item);
      })
      .filter(Boolean);
    if (messages.length > 0) return messages.join(" | ");
  }
  return fallback;
}

export function formatApiErrorForUser(error: unknown): string {
  if (error instanceof ApiError) {
    const cloud = isCloudMode();
    if (error.isNetworkError || error.status === 0) {
      return cloud
        ? "Network error while contacting the cloud service. Please check your internet connection and try again."
        : `Cannot reach the Personal Voice Studio backend at ${getApiBaseUrl()}. Make sure FastAPI is running on port 8000.`;
    }
    const cleanDetail = error.detail
      .replace(/PGRST\d+:\s*/gi, "")
      .replace(/\s*\(HTTP \d+\)/gi, "")
      .trim();
    if (cloud) {
      switch (error.status) {
        case 400:
          return cleanDetail || "Invalid request. Please check your inputs and try again.";
        case 401:
          return "Your session has expired. Please sign in again.";
        case 403:
          return "You do not have permission to perform this action.";
        case 404:
          return cleanDetail || "The requested item could not be found.";
        case 409:
          return cleanDetail || "This action conflicts with the current state.";
        case 413:
          return cleanDetail || "Uploaded file exceeds the 45 MiB size limit.";
        case 422:
          return cleanDetail || "Please review the required fields before continuing.";
        case 503:
          return cleanDetail || "The voice generator is temporarily unavailable.";
        default:
          return cleanDetail || `Unexpected error (${error.status}). Please try again.`;
      }
    }
    switch (error.status) {
      case 400:
        return `Invalid request (400): ${error.detail}`;
      case 404:
        return `Not found (404): ${error.detail}`;
      case 409:
        return `Action conflict (409): ${error.detail}`;
      case 413:
        return `Upload too large (413): ${error.detail}`;
      case 422:
        return `Validation failed (422): ${error.detail}`;
      case 503:
        return `Engine unavailable (503): ${error.detail}`;
      default:
        return `Backend error (${error.status}): ${error.detail}`;
    }
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Unexpected error. Please try again.";
}

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
  baseUrl = getApiBaseUrl(),
): Promise<T> {
  if (!baseUrl) {
    throw new ApiError(
      503,
      "Remote backend integration is pending. The local Mac inference backend is not exposed publicly.",
      false,
    );
  }
  const url = `${baseUrl}${path}`;
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers,
      cache: "no-store",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network connection failed.";
    throw new ApiError(0, msg, true);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let parsed: unknown = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      parsed = await response.json();
    } catch {
      parsed = null;
    }
  } else {
    const text = await response.text().catch(() => "");
    parsed = text ? { detail: text } : null;
  }

  if (!response.ok) {
    const fallback = response.statusText || `HTTP ${response.status}`;
    throw new ApiError(response.status, extractErrorMessage(parsed, fallback), false);
  }

  return parsed as T;
}

// ---------------------------------------------------------------------------
// Health, Engine & Languages
// ---------------------------------------------------------------------------

export function getHealth(baseUrl?: string): Promise<HealthResponse> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudGetHealth());
  return requestJson<HealthResponse>("/api/v1/health", { method: "GET" }, baseUrl);
}

export function getEngineStatus(baseUrl?: string): Promise<EngineStatusResponse> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudGetEngineStatus());
  return requestJson<EngineStatusResponse>("/api/v1/engine", { method: "GET" }, baseUrl);
}

export function getLanguages(baseUrl?: string): Promise<LanguagesResponse> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudGetLanguages());
  return requestJson<LanguagesResponse>("/api/v1/languages", { method: "GET" }, baseUrl);
}

// ---------------------------------------------------------------------------
// Voice Profiles
// ---------------------------------------------------------------------------

export function listProfiles(includeArchived = false, baseUrl?: string): Promise<VoiceProfileOut[]> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudListProfiles(includeArchived));
  const query = includeArchived ? "?include_archived=true" : "";
  return requestJson<VoiceProfileOut[]>(`/api/v1/profiles${query}`, { method: "GET" }, baseUrl);
}

export function getProfile(profileId: string, baseUrl?: string): Promise<VoiceProfileOut> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudGetProfile(profileId));
  return requestJson<VoiceProfileOut>(`/api/v1/profiles/${encodeURIComponent(profileId)}`, { method: "GET" }, baseUrl);
}

export function createProfile(payload: VoiceProfileCreate, baseUrl?: string): Promise<VoiceProfileOut> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudCreateProfile(payload));
  return requestJson<VoiceProfileOut>(
    "/api/v1/profiles",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    baseUrl,
  );
}

export function updateProfile(
  profileId: string,
  payload: VoiceProfileUpdate,
  baseUrl?: string,
): Promise<VoiceProfileOut> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudUpdateProfile(profileId, payload));
  return requestJson<VoiceProfileOut>(
    `/api/v1/profiles/${encodeURIComponent(profileId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
    baseUrl,
  );
}

export function archiveProfile(profileId: string, baseUrl?: string): Promise<VoiceProfileOut> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudArchiveProfile(profileId));
  return requestJson<VoiceProfileOut>(
    `/api/v1/profiles/${encodeURIComponent(profileId)}/archive`,
    { method: "POST" },
    baseUrl,
  );
}

export function activateProfileRecording(
  profileId: string,
  recordingId: string,
  baseUrl?: string,
): Promise<VoiceProfileOut> {
  if (shouldUseCloud(baseUrl)) {
    return wrapCloud(() => cloud.cloudActivateProfileRecording(profileId, recordingId));
  }
  return requestJson<VoiceProfileOut>(
    `/api/v1/profiles/${encodeURIComponent(profileId)}/recordings/${encodeURIComponent(recordingId)}/activate`,
    { method: "POST" },
    baseUrl,
  );
}

export function validateProfile(profileId: string, baseUrl?: string): Promise<ProfileValidationResponse> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudValidateProfile(profileId));
  return requestJson<ProfileValidationResponse>(
    `/api/v1/profiles/${encodeURIComponent(profileId)}/validate`,
    { method: "GET" },
    baseUrl,
  );
}

export function updateProfileTranscript(
  profileId: string,
  payload: TranscriptUpdateRequest,
  baseUrl?: string,
): Promise<VoiceProfileOut> {
  if (shouldUseCloud(baseUrl)) {
    return wrapCloud(() => cloud.cloudUpdateProfileTranscript(profileId, payload));
  }
  return requestJson<VoiceProfileOut>(
    `/api/v1/profiles/${encodeURIComponent(profileId)}/transcript`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    },
    baseUrl,
  );
}

/**
 * Uploads a reference recording via XMLHttpRequest so the UI can show
 * true upload percentage progress while keeping exact Stage 8 multipart fields.
 */
export function uploadProfileRecording(
  profileId: string,
  params: {
    file: File;
    language: TtsLanguage;
    referenceTranscript: string;
    onProgress?: (percent: number) => void;
  },
  baseUrl?: string,
): Promise<VoiceProfileOut> {
  if (shouldUseCloud(baseUrl)) {
    return wrapCloud(() => cloud.cloudUploadProfileRecording(profileId, params));
  }
  const resolvedBaseUrl = baseUrl ?? getApiBaseUrl();
  const form = new FormData();
  form.append("file", params.file);
  form.append("language", params.language);
  form.append("reference_transcript", params.referenceTranscript);

  if (typeof XMLHttpRequest === "undefined") {
    return requestJson<VoiceProfileOut>(
      `/api/v1/profiles/${encodeURIComponent(profileId)}/recordings`,
      { method: "POST", body: form },
      resolvedBaseUrl,
    );
  }

  return new Promise<VoiceProfileOut>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${resolvedBaseUrl}/api/v1/profiles/${encodeURIComponent(profileId)}/recordings`);

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && params.onProgress) {
        const pct = Math.min(100, Math.round((evt.loaded / evt.total) * 100));
        params.onProgress(pct);
      }
    };

    xhr.onerror = () => {
      reject(new ApiError(0, "Network error while uploading reference recording.", true));
    };

    xhr.onload = () => {
      let parsed: unknown = null;
      try {
        parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        parsed = xhr.responseText ? { detail: xhr.responseText } : null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        if (params.onProgress) params.onProgress(100);
        resolve(parsed as VoiceProfileOut);
      } else {
        reject(new ApiError(xhr.status, extractErrorMessage(parsed, xhr.statusText || "Upload failed."), false));
      }
    };

    xhr.send(form);
  });
}

// ---------------------------------------------------------------------------
// Projects & Scripts
// ---------------------------------------------------------------------------

export function listProjects(includeArchived = false, baseUrl?: string): Promise<ProjectOut[]> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudListProjects(includeArchived));
  const query = includeArchived ? "?include_archived=true" : "";
  return requestJson<ProjectOut[]>(`/api/v1/projects${query}`, { method: "GET" }, baseUrl);
}

export function getProject(projectId: string, baseUrl?: string): Promise<ProjectOut> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudGetProject(projectId));
  return requestJson<ProjectOut>(`/api/v1/projects/${encodeURIComponent(projectId)}`, { method: "GET" }, baseUrl);
}

export function createProject(payload: ProjectCreate, baseUrl?: string): Promise<ProjectOut> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudCreateProject(payload));
  return requestJson<ProjectOut>(
    "/api/v1/projects",
    { method: "POST", body: JSON.stringify(payload) },
    baseUrl,
  );
}

export function updateProject(
  projectId: string,
  payload: ProjectUpdate,
  baseUrl?: string,
): Promise<ProjectOut> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudUpdateProject(projectId, payload));
  return requestJson<ProjectOut>(
    `/api/v1/projects/${encodeURIComponent(projectId)}`,
    { method: "PATCH", body: JSON.stringify(payload) },
    baseUrl,
  );
}

export function archiveProject(projectId: string, baseUrl?: string): Promise<ProjectOut> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudArchiveProject(projectId));
  return requestJson<ProjectOut>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/archive`,
    { method: "POST" },
    baseUrl,
  );
}

export function listScripts(projectId?: string, baseUrl?: string): Promise<ScriptOut[]> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudListScripts(projectId));
  const query = projectId ? `?project_id=${encodeURIComponent(projectId)}` : "";
  return requestJson<ScriptOut[]>(`/api/v1/scripts${query}`, { method: "GET" }, baseUrl);
}

export function getScript(scriptId: string, baseUrl?: string): Promise<ScriptOut> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudGetScript(scriptId));
  return requestJson<ScriptOut>(`/api/v1/scripts/${encodeURIComponent(scriptId)}`, { method: "GET" }, baseUrl);
}

export function createScript(payload: ScriptCreate, baseUrl?: string): Promise<ScriptOut> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudCreateScript(payload));
  return requestJson<ScriptOut>(
    "/api/v1/scripts",
    { method: "POST", body: JSON.stringify(payload) },
    baseUrl,
  );
}

export function updateScript(
  scriptId: string,
  payload: ScriptUpdate,
  baseUrl?: string,
): Promise<ScriptOut> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudUpdateScript(scriptId, payload));
  return requestJson<ScriptOut>(
    `/api/v1/scripts/${encodeURIComponent(scriptId)}`,
    { method: "PATCH", body: JSON.stringify(payload) },
    baseUrl,
  );
}

export function cleanupScript(
  scriptId: string,
  payload: ScriptCleanupRequest,
  baseUrl?: string,
): Promise<ScriptCleanupResponse> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudCleanupScript(scriptId, payload));
  return requestJson<ScriptCleanupResponse>(
    `/api/v1/scripts/${encodeURIComponent(scriptId)}/cleanup`,
    { method: "POST", body: JSON.stringify(payload) },
    baseUrl,
  );
}

export function deleteScript(scriptId: string, baseUrl?: string): Promise<void> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudDeleteScript(scriptId));
  return requestJson<void>(`/api/v1/scripts/${encodeURIComponent(scriptId)}`, { method: "DELETE" }, baseUrl);
}

// ---------------------------------------------------------------------------
// Generation Jobs & Segments
// ---------------------------------------------------------------------------

export function listJobs(projectId?: string, baseUrl?: string): Promise<GenerationJobOut[]> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudListJobs(projectId));
  const query = projectId ? `?project_id=${encodeURIComponent(projectId)}` : "";
  return requestJson<GenerationJobOut[]>(`/api/v1/jobs${query}`, { method: "GET" }, baseUrl);
}

export function getJob(jobId: string, baseUrl?: string): Promise<GenerationJobOut> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudGetJob(jobId));
  return requestJson<GenerationJobOut>(`/api/v1/jobs/${encodeURIComponent(jobId)}`, { method: "GET" }, baseUrl);
}

export function getJobProgress(jobId: string, baseUrl?: string): Promise<JobProgressResponse> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudGetJobProgress(jobId));
  return requestJson<JobProgressResponse>(
    `/api/v1/jobs/${encodeURIComponent(jobId)}/progress`,
    { method: "GET" },
    baseUrl,
  );
}

export function listJobSegments(jobId: string, baseUrl?: string): Promise<GenerationSegmentOut[]> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudListJobSegments(jobId));
  return requestJson<GenerationSegmentOut[]>(
    `/api/v1/jobs/${encodeURIComponent(jobId)}/segments`,
    { method: "GET" },
    baseUrl,
  );
}

export function submitGenerationJob(payload: JobCreateRequest, baseUrl?: string): Promise<GenerationJobOut> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudSubmitGenerationJob(payload));
  return requestJson<GenerationJobOut>(
    "/api/v1/jobs",
    { method: "POST", body: JSON.stringify(payload) },
    baseUrl,
  );
}

export function retryFailedSections(jobId: string, baseUrl?: string): Promise<GenerationJobOut> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudRetryFailedSections(jobId));
  return requestJson<GenerationJobOut>(
    `/api/v1/jobs/${encodeURIComponent(jobId)}/retry-failed`,
    { method: "POST" },
    baseUrl,
  );
}

export function regenerateSegment(
  jobId: string,
  segmentIndex: number,
  baseUrl?: string,
): Promise<GenerationJobOut> {
  if (shouldUseCloud(baseUrl)) {
    return Promise.reject(
      new ApiError(
        400,
        "Single-segment regeneration is only available in local Mac mode. Use Retry Failed or create a new job.",
        false,
      ),
    );
  }
  return requestJson<GenerationJobOut>(
    `/api/v1/jobs/${encodeURIComponent(jobId)}/segments/${segmentIndex}/regenerate`,
    { method: "POST" },
    baseUrl,
  );
}

export function cancelJob(jobId: string, baseUrl?: string): Promise<GenerationJobOut> {
  if (shouldUseCloud(baseUrl)) return wrapCloud(() => cloud.cloudCancelJob(jobId));
  return requestJson<GenerationJobOut>(
    `/api/v1/jobs/${encodeURIComponent(jobId)}/cancel`,
    { method: "POST" },
    baseUrl,
  );
}

// ---------------------------------------------------------------------------
// Audio Playback & Exports
// ---------------------------------------------------------------------------

export function getSegmentAudioUrl(jobId: string, segmentIndex: number, baseUrl = getApiBaseUrl()): string {
  return `${baseUrl}/api/v1/audio/jobs/${encodeURIComponent(jobId)}/segments/${segmentIndex}`;
}

export function getJobExportUrl(
  jobId: string,
  format: "wav" | "mp3" | "srt",
  baseUrl = getApiBaseUrl(),
): string {
  return `${baseUrl}/api/v1/audio/jobs/${encodeURIComponent(jobId)}/${format}`;
}

export async function resolvePlayableJobAudioUrl(
  jobId: string,
  audio?: { storage_wav_path?: string | null; storage_mp3_path?: string | null } | null,
): Promise<string> {
  if (isCloudMode()) {
    const preferredFormat = audio?.storage_mp3_path ? "mp3" : "wav";
    return wrapCloud(() => cloud.cloudGetJobExportSignedUrl(jobId, preferredFormat));
  }
  return getJobExportUrl(jobId, "wav");
}

export async function downloadAudioExportWithProgress(
  jobId: string,
  format: "wav" | "mp3" | "srt",
  onProgress?: (percent: number | null, loadedBytes: number) => void,
  baseUrl?: string,
): Promise<{ blob: Blob; filename: string }> {
  if (shouldUseCloud(baseUrl)) {
    return wrapCloud(() => cloud.cloudDownloadExportWithProgress(jobId, format, onProgress));
  }
  const url = getJobExportUrl(jobId, format, baseUrl ?? getApiBaseUrl());
  let response: Response;
  try {
    response = await fetch(url, { method: "GET", cache: "no-store" });
  } catch (err) {
    throw new ApiError(0, err instanceof Error ? err.message : "Network error during download.", true);
  }

  if (!response.ok) {
    let parsed: unknown = null;
    try {
      parsed = await response.json();
    } catch {
      parsed = null;
    }
    throw new ApiError(response.status, extractErrorMessage(parsed, `Download failed (${response.status})`), false);
  }

  const contentLengthHeader = response.headers.get("content-length");
  const totalBytes = contentLengthHeader ? Number(contentLengthHeader) : 0;
  const filename = `${jobId}.${format}`;

  if (!response.body) {
    const blob = await response.blob();
    if (onProgress) onProgress(100, blob.size);
    return { blob, filename };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      if (onProgress) {
        onProgress(totalBytes > 0 ? Math.min(100, Math.round((loaded / totalBytes) * 100)) : null, loaded);
      }
    }
  }

  const mimeMap = {
    wav: "audio/wav",
    mp3: "audio/mpeg",
    srt: "application/x-subrip",
  };
  const blobParts = chunks.map((chunk) => {
    const copy = new Uint8Array(chunk.byteLength);
    copy.set(chunk);
    return copy.buffer;
  });
  const blob = new Blob(blobParts, { type: mimeMap[format] });
  if (onProgress) onProgress(100, loaded);
  return { blob, filename };
}
