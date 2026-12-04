"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  AudioWaveform,
  CheckCircle2,
  Clock,
  Lock,
  Mic2,
  Play,
  RefreshCw,
  RotateCcw,
  StopCircle,
} from "lucide-react";
import {
  cancelJob,
  createScript,
  formatApiErrorForUser,
  getJob,
  getJobExportUrl,
  getJobProgress,
  getSegmentAudioUrl,
  listJobs,
  listJobSegments,
  listProfiles,
  listProjects,
  listScripts,
  regenerateSegment,
  resolvePlayableJobAudioUrl,
  retryFailedSections,
  submitGenerationJob,
  validateProfile,
} from "@/lib/api";
import { isCloudMode } from "@/lib/supabaseClient";
import {
  analyzeScriptText,
  detectScriptLanguage,
  formatDateTime,
  formatDuration,
  formatExactSeconds,
  isTerminalJobStatus,
  languageLabel,
  shortHash,
  validateTtsLanguageInput,
} from "@/lib/format";
import { useStudio } from "@/context/StudioContext";
import { ExportButtons } from "@/components/ExportButtons";
import { EmptyState, ErrorBanner, InfoBanner, LoadingState, SuccessBanner } from "@/components/StateBoxes";
import { StatusBadge } from "@/components/StatusBadge";
import { StudioAudioPlayer } from "@/components/StudioAudioPlayer";
import type {
  GenerationJobOut,
  GenerationSegmentOut,
  ProfileValidationResponse,
  ProjectOut,
  ScriptOut,
  TextSource,
  TtsLanguage,
  VoiceProfileOut,
} from "@/types/api";

const LAST_JOB_KEY = "pvs_last_monitored_job_id_v1";

function GenerateStudioContent() {
  const searchParams = useSearchParams();
  const { apiBaseUrl, cloudMode, connectionState, engine, backendReachable, playTrack, refreshSystemStatus } =
    useStudio();

  const [profiles, setProfiles] = useState<VoiceProfileOut[]>([]);
  const [projects, setProjects] = useState<ProjectOut[]>([]);
  const [scripts, setScripts] = useState<ScriptOut[]>([]);
  const [jobs, setJobs] = useState<GenerationJobOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Generation Form State
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [selectedProfileId, setSelectedProfileId] = useState("");
  const [profileValidation, setProfileValidation] = useState<ProfileValidationResponse | null>(null);
  const [ttsLanguage, setTtsLanguage] = useState<TtsLanguage>("en");
  const [languageMode, setLanguageMode] = useState<"auto" | TtsLanguage>("auto");
  const [scriptMode, setScriptMode] = useState<"existing" | "inline">("inline");
  const [selectedScriptId, setSelectedScriptId] = useState("");
  const [textSource, setTextSource] = useState<TextSource>("edited");
  const [inlineTitle, setInlineTitle] = useState("");
  const [inlineText, setInlineText] = useState("");
  const [chunkMaxChars, setChunkMaxChars] = useState(2000);
  const [pauseMs, setPauseMs] = useState(350);
  const [submitting, setSubmitting] = useState(false);

  // Active Monitored Job State
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [activeJob, setActiveJob] = useState<GenerationJobOut | null>(null);
  const [segments, setSegments] = useState<GenerationSegmentOut[]>([]);
  const [jobActionBusy, setJobActionBusy] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const pollTimerRef = useRef<number | null>(null);

  const activeProfiles = useMemo(() => profiles.filter((p) => p.status !== "archived"), [profiles]);
  const activeProjects = useMemo(() => projects.filter((p) => p.status !== "archived"), [projects]);

  const projectScripts = useMemo(
    () => scripts.filter((s) => !selectedProjectId || s.project_id === selectedProjectId),
    [scripts, selectedProjectId],
  );

  const selectedProfile = useMemo(
    () => profiles.find((p) => p.id === selectedProfileId) || null,
    [profiles, selectedProfileId],
  );

  const selectedScript = useMemo(
    () => scripts.find((s) => s.id === selectedScriptId) || null,
    [scripts, selectedScriptId],
  );

  const loadJobDetails = useCallback(async (jobId: string) => {
    try {
      const [jobData, segs] = await Promise.all([getJob(jobId), listJobSegments(jobId)]);
      setActiveJob(jobData);
      setSegments(segs);
      try {
        window.localStorage.setItem(LAST_JOB_KEY, jobId);
      } catch {
        // ignore storage error
      }
    } catch (err) {
      setError(formatApiErrorForUser(err));
    }
  }, []);

  const loadStudio = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [profList, projList, scriptList, jobList] = await Promise.all([
        listProfiles(true),
        listProjects(true),
        listScripts(),
        listJobs(),
      ]);
      setProfiles(profList);
      setProjects(projList);
      setScripts(scriptList);
      setJobs(jobList);

      const qpProject = searchParams.get("projectId");
      const qpProfile = searchParams.get("profileId");
      const qpScript = searchParams.get("scriptId");
      const qpJob = searchParams.get("jobId");

      const firstActiveProj = projList.find((p) => p.status !== "archived");
      const initProjId =
        (qpProject && projList.some((p) => p.id === qpProject) && qpProject) ||
        selectedProjectId ||
        firstActiveProj?.id ||
        "";
      setSelectedProjectId(initProjId);

      const initProj = projList.find((p) => p.id === initProjId);
      if (initProj && (initProj.default_language === "en" || initProj.default_language === "te")) {
        setTtsLanguage(initProj.default_language);
      }

      const firstActiveProf = profList.find((p) => p.status !== "archived");
      const initProfId =
        (qpProfile && profList.some((p) => p.id === qpProfile) && qpProfile) ||
        selectedProfileId ||
        (initProj?.default_profile_id &&
          profList.some((p) => p.id === initProj.default_profile_id && p.status !== "archived") &&
          initProj.default_profile_id) ||
        firstActiveProf?.id ||
        "";
      setSelectedProfileId(initProfId);

      const matchingScripts = scriptList.filter((s) => !initProjId || s.project_id === initProjId);
      const initScriptId =
        (qpScript && scriptList.some((s) => s.id === qpScript) && qpScript) ||
        selectedScriptId ||
        matchingScripts[0]?.id ||
        "";
      setSelectedScriptId(initScriptId);
      if (qpScript && scriptList.some((s) => s.id === qpScript)) {
        setScriptMode("existing");
      }

      let savedJobId: string | null = null;
      try {
        savedJobId = window.localStorage.getItem(LAST_JOB_KEY);
      } catch {
        savedJobId = null;
      }

      const targetJobId =
        (qpJob && jobList.some((j) => j.id === qpJob) && qpJob) ||
        (activeJobId && jobList.some((j) => j.id === activeJobId) && activeJobId) ||
        (savedJobId && jobList.some((j) => j.id === savedJobId) && savedJobId) ||
        jobList[0]?.id ||
        null;

      setActiveJobId(targetJobId);
      if (targetJobId) {
        await loadJobDetails(targetJobId);
      } else {
        setActiveJob(null);
        setSegments([]);
      }
    } catch (err) {
      setError(formatApiErrorForUser(err));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadStudio();
  }, [loadStudio]);

  // Validate selected voice profile explicitly whenever user selects/switches it
  useEffect(() => {
    if (!selectedProfileId) {
      setProfileValidation(null);
      return;
    }
    let cancelled = false;
    void validateProfile(selectedProfileId)
      .then((res) => {
        if (!cancelled) setProfileValidation(res);
      })
      .catch(() => {
        if (!cancelled) setProfileValidation(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedProfileId]);

  // Sync project scripts selection when project switches
  useEffect(() => {
    if (!selectedProjectId) return;
    if (selectedScript && selectedScript.project_id === selectedProjectId) return;
    const first = projectScripts[0]?.id || "";
    setSelectedScriptId(first);
  }, [selectedProjectId, projectScripts, selectedScript]);

  // Poll active job ONLY while queued or running; cleanly stop on terminal statuses or unmount
  useEffect(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (!activeJobId || !activeJob || isTerminalJobStatus(activeJob.status)) {
      return;
    }

    const tick = async () => {
      try {
        const prog = await getJobProgress(activeJobId);
        const changed =
          prog.status !== activeJob.status ||
          prog.completed_segments !== activeJob.completed_segments ||
          prog.failed_segments !== activeJob.failed_segments;

        if (changed) {
          const [fullJob, segList, allJobs] = await Promise.all([
            getJob(activeJobId),
            listJobSegments(activeJobId),
            listJobs(),
          ]);
          setActiveJob(fullJob);
          setSegments(segList);
          setJobs(allJobs);
        }

        if (isTerminalJobStatus(prog.status) && pollTimerRef.current !== null) {
          window.clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
      } catch (err) {
        setError(formatApiErrorForUser(err));
      }
    };

    pollTimerRef.current = window.setInterval(() => {
      void tick();
    }, 1500);

    return () => {
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [activeJobId, activeJob?.status]);

  // Elapsed wait clock while job is queued/running
  useEffect(() => {
    if (!activeJob || isTerminalJobStatus(activeJob.status)) {
      setElapsedSeconds(0);
      return;
    }
    const anchor = activeJob.started_at || activeJob.created_at;
    const updateElapsed = () => {
      const startedMs = new Date(anchor).getTime();
      if (!Number.isNaN(startedMs)) {
        setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedMs) / 1000)));
      }
    };
    updateElapsed();
    const timer = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(timer);
  }, [activeJob]);

  const activeRecording = useMemo(() => {
    if (!selectedProfile || !selectedProfile.active_recording_id) return null;
    return selectedProfile.recordings.find((r) => r.id === selectedProfile.active_recording_id) || null;
  }, [selectedProfile]);

  const scriptTextPreview = useMemo(() => {
    if (scriptMode === "inline") return inlineText;
    if (!selectedScript) return "";
    return textSource === "original" ? selectedScript.original_text : selectedScript.edited_text;
  }, [scriptMode, inlineText, selectedScript, textSource]);

  const previewMetrics = useMemo(
    () => analyzeScriptText(scriptTextPreview, chunkMaxChars),
    [scriptTextPreview, chunkMaxChars],
  );

  const handleSubmitJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!selectedProjectId) {
      setError("Select an active project first.");
      return;
    }
    if (!selectedProfileId) {
      setError("Select a voice profile explicitly before generating speech.");
      return;
    }
    if (!languageResolution.ok) {
      setError(languageResolution.error);
      return;
    }

    setSubmitting(true);
    try {
      let targetScriptId = selectedScriptId;
      let targetTextSource: TextSource = textSource;

      const targetLanguage = languageResolution.resolvedLanguage;

      if (scriptMode === "inline") {
        if (!inlineText.trim()) {
          throw new Error("Enter or paste your script text before generating.");
        }
        const autoTitle =
          inlineTitle.trim() ||
          `Script · ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
        const createdScript = await createScript({
          project_id: selectedProjectId,
          title: autoTitle,
          language: languageResolution.scriptLanguage,
          original_text: inlineText,
        });
        targetScriptId = createdScript.id;
        targetTextSource = "original";
        setScripts((prev) => [createdScript, ...prev]);
        setSelectedScriptId(createdScript.id);
      }

      if (!targetScriptId) {
        throw new Error("Select or write a script first.");
      }

      const job = await submitGenerationJob({
        project_id: selectedProjectId,
        script_id: targetScriptId,
        profile_id: selectedProfileId,
        language: targetLanguage,
        text_source: targetTextSource,
        chunk_max_chars: chunkMaxChars,
        pause_ms: pauseMs,
      });

      setActiveJobId(job.id);
      setSuccess(
        `Request queued (${job.id}). Your audio will appear here as soon as generation completes.`,
      );
      await loadJobDetails(job.id);
      const updatedJobs = await listJobs();
      setJobs(updatedJobs);
    } catch (err) {
      setError(formatApiErrorForUser(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelJob = async () => {
    if (!activeJob) return;
    setJobActionBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await cancelJob(activeJob.id);
      setSuccess(
        activeJob.status === "queued"
          ? `Job ${activeJob.id} cancelled.`
          : `Cancel requested for job ${activeJob.id}. Worker is stopping safely...`,
      );
      await loadJobDetails(activeJob.id);
    } catch (err) {
      setError(`Cancellation failed: ${formatApiErrorForUser(err)}`);
    } finally {
      setJobActionBusy(false);
    }
  };

  const handleRetryFailed = async () => {
    if (!activeJob) return;
    setJobActionBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await retryFailedSections(activeJob.id);
      setSuccess(`Re-queued failed/cancelled sections for job ${activeJob.id}. Completed sections are preserved.`);
      await loadJobDetails(activeJob.id);
    } catch (err) {
      setError(formatApiErrorForUser(err));
    } finally {
      setJobActionBusy(false);
    }
  };

  const handleRegenerateSegment = async (segmentIndex: number) => {
    if (!activeJob) return;
    setJobActionBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await regenerateSegment(activeJob.id, segmentIndex);
      setSuccess(`Queued section #${segmentIndex + 1} for regeneration and automatic master re-stitching.`);
      await loadJobDetails(activeJob.id);
    } catch (err) {
      setError(formatApiErrorForUser(err));
    } finally {
      setJobActionBusy(false);
    }
  };

  const profileMap = new Map(profiles.map((p) => [p.id, p]));
  const scriptMap = new Map(scripts.map((s) => [s.id, s]));

  const jobProfile = activeJob ? profileMap.get(activeJob.profile_id) || null : null;
  const jobRecording =
    activeJob && jobProfile ? jobProfile.recordings.find((r) => r.id === activeJob.recording_id) || null : null;
  const jobScript = activeJob ? scriptMap.get(activeJob.script_id) || null : null;

  const scriptLanguageDetection = useMemo(
    () => detectScriptLanguage(scriptTextPreview),
    [scriptTextPreview],
  );
  const languageResolution = useMemo(
    () => validateTtsLanguageInput(scriptTextPreview, languageMode),
    [scriptTextPreview, languageMode],
  );
  const effectiveLanguage: TtsLanguage =
    languageResolution.ok ? languageResolution.resolvedLanguage : languageMode === "auto" ? ttsLanguage : languageMode;

  const autoButtonLabel = useMemo(() => {
    if (!scriptTextPreview.trim()) return "Auto (TE / EN)";
    if (scriptLanguageDetection.mode === "unsupported") return "Auto (Unsupported Script)";
    if (scriptLanguageDetection.mode === "uncertain") return "Auto (Uncertain)";
    if (scriptLanguageDetection.mode === "mixed") {
      return `Auto (Mixed · ${scriptLanguageDetection.recommendedTtsLanguage === "te" ? "Telugu" : "English"})`;
    }
    return `Auto (${scriptLanguageDetection.recommendedTtsLanguage === "te" ? "Telugu" : "English"})`;
  }, [scriptTextPreview, scriptLanguageDetection]);

  const referenceAlignmentWarning = useMemo(() => {
    if (!activeRecording) return null;
    const dur = activeRecording.duration_seconds ?? null;
    const refLen = activeRecording.reference_transcript.trim().length;
    if (dur !== null && dur > 12.5) {
      const rate = refLen / Math.min(dur, 12.0);
      if (rate < 6.0) {
        return `Active reference is ${dur.toFixed(1)}s with a ${refLen}-char transcript. SPRING_F5 uses the first ~12s of audio; upload an 8–11s clip with its exact verbatim transcript for accurate language and faster generation.`;
      }
      return `Active reference is ${dur.toFixed(1)}s (>12s). SPRING_F5 trims audio at ~12s—ensure the transcript matches those first 12 seconds verbatim.`;
    }
    if (dur !== null && dur > 3.0 && refLen > 0 && refLen / dur < 5.0) {
      return `Reference transcript (${refLen} chars for ${dur.toFixed(1)}s audio) looks unusually short—verify it matches the spoken words verbatim.`;
    }
    return null;
  }, [activeRecording]);

  const engineBlocked = !cloudMode && (!backendReachable || !engine?.ready);
  const cloudWorkerNotReady = cloudMode && !engine?.ready;

  return (
    <div className="stack-lg">
      {/* Prominent Selected Voice Profile Verification Strip */}
      <section className="active-voice-banner stack-sm" aria-label="Selected voice profile verification">
        <div className="row-between">
          <div className="row-wrap">
            <Mic2 size={18} />
            <span style={{ fontWeight: 700, fontSize: "1rem" }}>
              Selected Voice Profile:{" "}
              {selectedProfile ? `${selectedProfile.display_name} (${selectedProfile.owner_label})` : "None Selected"}
            </span>
            {profileValidation?.ready_for_generation ? (
              <span className="badge badge-success">
                <CheckCircle2 size={12} /> Verified Ready
              </span>
            ) : selectedProfile ? (
              <span className="badge badge-warn">
                <AlertTriangle size={12} /> Validation Incomplete
              </span>
            ) : null}
          </div>

          <div className="row-wrap">
            <span className="badge badge-muted">
              <Lock size={12} /> Stage 7F + NFE16: CFG 2.0 · NFE 16 · Sway -1.0 · Euler · EMA · CPU
            </span>
          </div>
        </div>

        {selectedProfile && activeRecording ? (
          <div className="field-hint row-wrap" style={{ gap: 14 }}>
            <span>
              <strong>Active Reference Recording:</strong> {activeRecording.original_filename}
            </span>
            <span>Lang: {languageLabel(activeRecording.language)}</span>
            <span>Duration: {formatExactSeconds(activeRecording.duration_seconds)}</span>
            <span>{activeRecording.sample_rate || 24000} Hz Mono</span>
            <span className="mono">SHA: {shortHash(activeRecording.original_sha256, 10)}</span>
          </div>
        ) : selectedProfile ? (
          <div className="field-hint">
            No active reference recording uploaded yet.{" "}
            <Link href="/profiles" style={{ textDecoration: "underline", fontWeight: 600 }}>
              Upload a reference recording in My Voice Profiles
            </Link>
            .
          </div>
        ) : (
          <div className="field-hint">
            Choose a voice profile below. Personal Voice Studio will never silently substitute another speaker&apos;s voice.
          </div>
        )}

        {profileValidation && !profileValidation.ready_for_generation && profileValidation.reasons.length > 0 ? (
          <div className="field-hint" style={{ color: "var(--amber)" }}>
            Readiness blockers: {profileValidation.reasons.join(" · ")}
          </div>
        ) : null}

        {referenceAlignmentWarning ? (
          <div className="field-hint" style={{ color: "var(--amber)" }}>
            Reference Notice: {referenceAlignmentWarning}
          </div>
        ) : null}
      </section>

      {error ? <ErrorBanner message={error} /> : null}
      {success ? <SuccessBanner message={success} /> : null}
      {loading ? <LoadingState message="Loading studio projects, voices, scripts, and jobs..." /> : null}

      {!loading ? (
        <div className="grid-studio">
          {/* Left Panel: Generation Configuration */}
          <section className="panel stack-md">
            <div className="panel-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="panel-title">Configure Speech Generation</h2>
                <p className="panel-desc">Supports 5–30+ minute Telugu, English, and mixed-script narration runs.</p>
              </div>
            </div>

            {engineBlocked || cloudWorkerNotReady ? (
              <div className="alert alert-warn" role="status">
                <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ flex: 1 }}>
                  <strong>{cloudMode ? "Mac Worker Status:" : "Voice Engine Unavailable:"}</strong>{" "}
                  {connectionState === "pending_cloud_backend"
                    ? "Remote backend integration is pending. Speech generation runs locally on the Intel Mac and is not reachable from this public Vercel preview."
                    : cloudMode
                      ? `${engine?.error_message || `Worker is ${engine?.status || "offline"}.`} New jobs can still be queued in Supabase Cloud and will start automatically once your Mac worker is ready.`
                      : !backendReachable
                        ? `Backend is disconnected (${apiBaseUrl}). Local Mac inference is not reachable from this browser session.`
                        : `${engine?.error_message || `Engine status is '${engine?.status}'.`} Submitting new jobs will return HTTP 503 until the engine is ready.`}
                </div>
                <button type="button" className="btn btn-sm" onClick={() => void refreshSystemStatus()}>
                  Re-check
                </button>
              </div>
            ) : null}

            <form className="stack-md" onSubmit={(e) => void handleSubmitJob(e)}>
              <label className="field">
                <span className="field-label">1. Voice Profile</span>
                <select
                  className="select"
                  value={selectedProfileId}
                  onChange={(e) => setSelectedProfileId(e.target.value)}
                  required
                >
                  <option value="">-- Select Voice Profile --</option>
                  {activeProfiles.map((prof) => (
                    <option key={prof.id} value={prof.id}>
                      {prof.display_name} ({prof.owner_label})
                    </option>
                  ))}
                </select>
              </label>

              <div className="field">
                <div className="row-between">
                  <span className="field-label">2. Script</span>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${scriptMode === "inline" ? "btn-primary" : ""}`}
                      onClick={() => setScriptMode("inline")}
                    >
                      Write / Paste
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${scriptMode === "existing" ? "btn-primary" : ""}`}
                      onClick={() => setScriptMode("existing")}
                    >
                      Saved Script
                    </button>
                  </div>
                </div>

                {scriptMode === "existing" ? (
                  <div className="stack-sm">
                    <select
                      className="select"
                      value={selectedScriptId}
                      onChange={(e) => setSelectedScriptId(e.target.value)}
                      required
                    >
                      <option value="">-- Select Saved Script --</option>
                      {projectScripts.map((scr) => (
                        <option key={scr.id} value={scr.id}>
                          {scr.title} ({scr.language.toUpperCase()})
                        </option>
                      ))}
                    </select>

                    <div className="row-wrap">
                      <label className="row-wrap" style={{ gap: 6, fontSize: "0.84rem" }}>
                        <input
                          type="radio"
                          name="textSource"
                          checked={textSource === "edited"}
                          onChange={() => setTextSource("edited")}
                        />
                        <span>Edited Version</span>
                      </label>
                      <label className="row-wrap" style={{ gap: 6, fontSize: "0.84rem" }}>
                        <input
                          type="radio"
                          name="textSource"
                          checked={textSource === "original"}
                          onChange={() => setTextSource("original")}
                        />
                        <span>Original Text</span>
                      </label>
                    </div>

                    <textarea
                      className="textarea telugu-text"
                      style={{ minHeight: 120 }}
                      value={scriptTextPreview}
                      readOnly
                      placeholder="Select a script to preview its text..."
                    />
                  </div>
                ) : (
                  <div className="stack-sm">
                    <textarea
                      className="textarea telugu-text"
                      style={{ minHeight: 140 }}
                      placeholder="Type or paste English, Telugu (తెలుగు), or mixed-script text..."
                      value={inlineText}
                      onChange={(e) => setInlineText(e.target.value)}
                      required
                    />
                  </div>
                )}

                <div className="field-hint row-between">
                  <span>
                    {previewMetrics.words} words · {previewMetrics.characters} chars
                  </span>
                  <span>{previewMetrics.estimatedSegments} section(s)</span>
                </div>
              </div>

              <div className="field">
                <span className="field-label">3. Language</span>
                <div className="row-wrap">
                  <button
                    type="button"
                    className={`btn btn-sm ${languageMode === "auto" ? "btn-primary" : ""}`}
                    onClick={() => setLanguageMode("auto")}
                  >
                    {autoButtonLabel}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${languageMode === "en" ? "btn-primary" : ""}`}
                    onClick={() => {
                      setLanguageMode("en");
                      setTtsLanguage("en");
                    }}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${languageMode === "te" ? "btn-primary" : ""}`}
                    onClick={() => {
                      setLanguageMode("te");
                      setTtsLanguage("te");
                    }}
                  >
                    Telugu (తెలుగు)
                  </button>
                </div>

                {scriptTextPreview.trim() && !languageResolution.ok ? (
                  <div className="field-hint" style={{ color: "var(--red)" }}>
                    {languageResolution.error}
                  </div>
                ) : null}

                {scriptTextPreview.trim() &&
                languageResolution.ok &&
                languageMode !== "auto" &&
                scriptLanguageDetection.mode !== "mixed" &&
                scriptLanguageDetection.recommendedTtsLanguage !== languageMode ? (
                  <div className="field-hint" style={{ color: "var(--amber)" }}>
                    Explicitly using {languageMode === "te" ? "Telugu (te)" : "English (en)"} as selected; numbers will be
                    converted in {languageMode === "te" ? "Telugu" : "English"}. Switch to Auto if unintentional.
                  </div>
                ) : null}
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={
                  submitting ||
                  !selectedProjectId ||
                  !selectedProfileId ||
                  !scriptTextPreview.trim() ||
                  !languageResolution.ok
                }
              >
                <AudioWaveform size={16} />
                <span>{submitting ? "Queueing Generation..." : "Generate Voice"}</span>
              </button>

              <details className="panel-elevated" style={{ padding: "10px 12px" }}>
                <summary style={{ cursor: "pointer", fontSize: "0.84rem", fontWeight: 600 }}>
                  Advanced Options (Project, Title, Chunking & Pauses)
                </summary>
                <div className="stack-sm" style={{ marginTop: 10 }}>
                  <label className="field">
                    <span className="field-label">Project</span>
                    <select
                      className="select"
                      value={selectedProjectId}
                      onChange={(e) => setSelectedProjectId(e.target.value)}
                      required
                    >
                      <option value="">-- Select a Project --</option>
                      {activeProjects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {scriptMode === "inline" ? (
                    <label className="field">
                      <span className="field-label">Script Title (optional)</span>
                      <input
                        className="input"
                        placeholder="Auto-named if left blank"
                        value={inlineTitle}
                        onChange={(e) => setInlineTitle(e.target.value)}
                      />
                    </label>
                  ) : null}
                  <div className="grid-2">
                    <label className="field">
                      <span className="field-label">Max Chars / Section (300–2000)</span>
                      <input
                        type="number"
                        min={300}
                        max={2000}
                        className="input"
                        value={chunkMaxChars}
                        onChange={(e) => setChunkMaxChars(Math.max(300, Math.min(2000, Number(e.target.value) || 2000)))}
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Section Pause (0–3000 ms)</span>
                      <input
                        type="number"
                        min={0}
                        max={3000}
                        step={50}
                        className="input"
                        value={pauseMs}
                        onChange={(e) => setPauseMs(Math.max(0, Math.min(3000, Number(e.target.value) || 0)))}
                      />
                    </label>
                  </div>
                </div>
              </details>
            </form>
          </section>

          {/* Right Panel: Live Long-Form Job Monitor & Sections */}
          <div className="stack-lg">
            <section className="panel stack-md">
              <div className="row-between">
                <div>
                  <h2 className="panel-title">Long-Form Job Monitor & Section Workbench</h2>
                  <p className="panel-desc">
                    Safe across browser refreshes; polls active jobs automatically without blocking the UI.
                  </p>
                </div>
                <div className="row-wrap">
                  <select
                    className="select"
                    style={{ width: 250 }}
                    value={activeJobId || ""}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setActiveJobId(nextId || null);
                      if (nextId) void loadJobDetails(nextId);
                    }}
                    aria-label="Switch monitored generation job"
                  >
                    <option value="">-- Select Job to Monitor --</option>
                    {jobs.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.id} · {j.status} ({j.completed_segments}/{j.total_segments})
                      </option>
                    ))}
                  </select>
                  {activeJobId ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void loadJobDetails(activeJobId)}
                    >
                      <RefreshCw size={14} />
                    </button>
                  ) : null}
                </div>
              </div>

              {!activeJob ? (
                <EmptyState
                  title="No generation job selected"
                  description="Configure a script and voice profile on the left and submit a job, or choose a historical job above."
                />
              ) : (
                <>
                  {/* Job Provenance & Progress */}
                  <div className="panel-elevated stack-md">
                    <div className="row-between">
                      <div className="row-wrap">
                        <strong className="mono">{activeJob.id}</strong>
                        <StatusBadge status={activeJob.status} />
                        <span className="badge badge-muted">{languageLabel(activeJob.language)}</span>
                      </div>
                      <span className="field-hint">Created {formatDateTime(activeJob.created_at)}</span>
                    </div>

                    <div className="field-hint row-wrap" style={{ gap: 12 }}>
                      <span>
                        <strong>Script:</strong> {jobScript ? jobScript.title : activeJob.script_id} (
                        {activeJob.text_source})
                      </span>
                      <span>
                        <strong>Voice Profile:</strong> {jobProfile ? jobProfile.display_name : activeJob.profile_id}
                      </span>
                      <span>
                        <strong>Ref Recording:</strong>{" "}
                        {jobRecording ? jobRecording.original_filename : activeJob.recording_id}
                      </span>
                    </div>

                    {!isTerminalJobStatus(activeJob.status) ? (
                      <InfoBanner
                        message={`CPU synthesis running in background worker (elapsed ${formatDuration(elapsedSeconds)}). Multi-section CPU generation can take several minutes—you may browse other pages or refresh safely without interrupting progress.`}
                      />
                    ) : null}

                    {activeJob.error_message ? (
                      <ErrorBanner title="Job Error" message={activeJob.error_message} />
                    ) : null}

                    <div className="grid-4">
                      <div className="stat-card" style={{ padding: 12 }}>
                        <div className="stat-label">Total Sections</div>
                        <div className="stat-value" style={{ fontSize: "1.3rem" }}>
                          {activeJob.total_segments}
                        </div>
                      </div>
                      <div className="stat-card" style={{ padding: 12 }}>
                        <div className="stat-label">Completed</div>
                        <div className="stat-value" style={{ fontSize: "1.3rem", color: "var(--emerald)" }}>
                          {activeJob.completed_segments}
                        </div>
                      </div>
                      <div className="stat-card" style={{ padding: 12 }}>
                        <div className="stat-label">Failed</div>
                        <div className="stat-value" style={{ fontSize: "1.3rem", color: "var(--rose)" }}>
                          {activeJob.failed_segments}
                        </div>
                      </div>
                      <div className="stat-card" style={{ padding: 12 }}>
                        <div className="stat-label">Progress</div>
                        <div className="stat-value" style={{ fontSize: "1.3rem" }}>
                          {activeJob.progress_percent}%
                        </div>
                      </div>
                    </div>

                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${activeJob.progress_percent}%` }} />
                    </div>

                    <div className="row-wrap">
                      {!isTerminalJobStatus(activeJob.status) ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          disabled={jobActionBusy || activeJob.cancel_requested}
                          onClick={() => void handleCancelJob()}
                        >
                          <StopCircle size={14} />
                          <span>{activeJob.cancel_requested ? "Cancelling..." : "Cancel Job"}</span>
                        </button>
                      ) : null}

                      {(activeJob.status === "partial_failed" ||
                        activeJob.status === "failed" ||
                        activeJob.status === "cancelled") &&
                      segments.some((s) => s.status === "failed" || s.status === "cancelled") ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={jobActionBusy}
                          onClick={() => void handleRetryFailed()}
                        >
                          <RotateCcw size={14} />
                          <span>Retry Failed Sections</span>
                        </button>
                      ) : null}

                      {activeJob.generated_audio ? (
                        <Link
                          href={`/exports?jobId=${encodeURIComponent(activeJob.id)}`}
                          className="btn btn-sm btn-emerald"
                        >
                          <span>Open Full Audio & Exports</span>
                        </Link>
                      ) : null}
                    </div>
                  </div>

                  {/* Completed Audio Player & Exports */}
                  {activeJob.generated_audio ? (
                    <CloudAwareMasterPlayer
                      jobId={activeJob.id}
                      audio={activeJob.generated_audio}
                      title={`Master Stitched Audio — ${jobScript ? jobScript.title : activeJob.id}`}
                      subtitle={`${formatDuration(activeJob.generated_audio.duration_seconds)} · ${activeJob.generated_audio.sample_rate} Hz Mono · RMS ${activeJob.generated_audio.rms_dbfs ?? "—"} dBFS`}
                      profileName={jobProfile ? jobProfile.display_name : activeJob.profile_id}
                      recordingLabel={jobRecording ? jobRecording.original_filename : activeJob.recording_id}
                    />
                  ) : null}

                  {/* Ordered Sections Breakdown */}
                  <div className="stack-sm">
                    <div className="row-between">
                      <h3 className="panel-title">Generated Sections ({segments.length})</h3>
                      <span className="field-hint">
                        Chunk max: {activeJob.chunk_max_chars} chars · Pause: {activeJob.pause_ms} ms
                      </span>
                    </div>

                    {segments.map((seg) => {
                      const canPlay = seg.status === "completed";
                      const canRegen = isTerminalJobStatus(activeJob.status);
                      return (
                        <div key={seg.id} className="panel-elevated stack-sm">
                          <div className="row-between">
                            <div className="row-wrap">
                              <span className="mono" style={{ fontWeight: 700 }}>
                                #{seg.segment_index + 1}
                              </span>
                              <StatusBadge status={seg.status} />
                              {seg.duration_seconds !== null ? (
                                <span className="field-hint">
                                  Audio: {formatExactSeconds(seg.duration_seconds)}
                                </span>
                              ) : null}
                              {seg.generation_time_seconds !== null ? (
                                <span className="field-hint">
                                  <Clock size={12} style={{ verticalAlign: "middle" }} /> CPU:{" "}
                                  {formatExactSeconds(seg.generation_time_seconds)}
                                </span>
                              ) : null}
                              <span className="field-hint">Attempts: {seg.attempt_count}</span>
                            </div>

                            {!isCloudMode() ? (
                              <div className="row-wrap" style={{ gap: 6 }}>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-primary"
                                  disabled={!canPlay}
                                  onClick={() =>
                                    playTrack({
                                      src: getSegmentAudioUrl(activeJob.id, seg.segment_index),
                                      title: `Section #${seg.segment_index + 1} — ${jobScript ? jobScript.title : activeJob.id}`,
                                      subtitle: formatExactSeconds(seg.duration_seconds),
                                      profileName: jobProfile ? jobProfile.display_name : activeJob.profile_id,
                                      recordingLabel: jobRecording
                                        ? jobRecording.original_filename
                                        : activeJob.recording_id,
                                      jobId: activeJob.id,
                                      segmentIndex: seg.segment_index,
                                    })
                                  }
                                >
                                  <Play size={13} />
                                  <span>Play Section</span>
                                </button>

                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  disabled={!canRegen || jobActionBusy}
                                  onClick={() => void handleRegenerateSegment(seg.segment_index)}
                                >
                                  <RotateCcw size={13} />
                                  <span>Regenerate</span>
                                </button>
                              </div>
                            ) : null}
                          </div>

                          <div className="telugu-text" style={{ fontSize: "0.94rem" }}>
                            {seg.text_chunk}
                          </div>

                          {seg.error_message ? (
                            <div className="alert alert-error" style={{ padding: "8px 10px", fontSize: "0.82rem" }}>
                              {seg.error_message}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function CloudAwareMasterPlayer({
  jobId,
  audio,
  title,
  subtitle,
  profileName,
  recordingLabel,
}: {
  jobId: string;
  audio: NonNullable<GenerationJobOut["generated_audio"]>;
  title: string;
  subtitle: string;
  profileName: string;
  recordingLabel: string;
}) {
  const cloud = isCloudMode();
  const [src, setSrc] = useState<string>(cloud ? "" : getJobExportUrl(jobId, "wav"));

  useEffect(() => {
    if (!cloud) {
      setSrc(getJobExportUrl(jobId, "wav"));
      return;
    }
    let active = true;
    void resolvePlayableJobAudioUrl(jobId, audio)
      .then((signedUrl) => {
        if (active) setSrc(signedUrl);
      })
      .catch(() => {
        if (active) setSrc("");
      });
    return () => {
      active = false;
    };
  }, [audio, cloud, jobId]);

  return (
    <div className="stack-md">
      {src ? (
        <StudioAudioPlayer
          src={src}
          title={title}
          subtitle={subtitle}
          profileName={profileName}
          recordingLabel={recordingLabel}
        />
      ) : (
        <div className="panel-elevated field-hint">Preparing signed playback URL...</div>
      )}
      <ExportButtons jobId={jobId} generatedAudio={audio} />
    </div>
  );
}

export default function GeneratePage() {
  return (
    <Suspense fallback={<LoadingState message="Loading Voice Generation Studio..." />}>
      <GenerateStudioContent />
    </Suspense>
  );
}
