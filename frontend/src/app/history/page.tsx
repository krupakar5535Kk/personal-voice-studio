"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp, FileAudio2, Play, RotateCcw, StopCircle } from "lucide-react";
import {
  cancelJob,
  formatApiErrorForUser,
  getSegmentAudioUrl,
  listJobs,
  listJobSegments,
  listProfiles,
  listProjects,
  listScripts,
  regenerateSegment,
  retryFailedSections,
} from "@/lib/api";
import {
  formatDateTime,
  formatDuration,
  formatExactSeconds,
  isTerminalJobStatus,
  languageLabel,
} from "@/lib/format";
import { useStudio } from "@/context/StudioContext";
import { isCloudMode } from "@/lib/supabaseClient";
import { EmptyState, ErrorBanner, LoadingState, SuccessBanner } from "@/components/StateBoxes";
import { StatusBadge } from "@/components/StatusBadge";
import type {
  GenerationJobOut,
  GenerationSegmentOut,
  ProjectOut,
  ScriptOut,
  VoiceProfileOut,
} from "@/types/api";

export default function HistoryPage() {
  const { playTrack } = useStudio();
  const [jobs, setJobs] = useState<GenerationJobOut[]>([]);
  const [profiles, setProfiles] = useState<VoiceProfileOut[]>([]);
  const [projects, setProjects] = useState<ProjectOut[]>([]);
  const [scripts, setScripts] = useState<ScriptOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [filterProject, setFilterProject] = useState("");
  const [filterProfile, setFilterProfile] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [searchTerm, setSearchTerm] = useState("");

  const [expandedJobId, setExpandedJobId] = useState<string | null>(null);
  const [expandedSegments, setExpandedSegments] = useState<GenerationSegmentOut[]>([]);
  const [loadingSegments, setLoadingSegments] = useState(false);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [jobList, profList, projList, scriptList] = await Promise.all([
        listJobs(),
        listProfiles(true),
        listProjects(true),
        listScripts(),
      ]);
      setJobs(jobList);
      setProfiles(profList);
      setProjects(projList);
      setScripts(scriptList);
    } catch (err) {
      setError(formatApiErrorForUser(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const toggleExpandJob = async (jobId: string) => {
    if (expandedJobId === jobId) {
      setExpandedJobId(null);
      setExpandedSegments([]);
      return;
    }
    setExpandedJobId(jobId);
    setLoadingSegments(true);
    try {
      const segs = await listJobSegments(jobId);
      setExpandedSegments(segs);
    } catch (err) {
      setError(formatApiErrorForUser(err));
    } finally {
      setLoadingSegments(false);
    }
  };

  const handleRetry = async (jobId: string) => {
    setError(null);
    setSuccess(null);
    try {
      await retryFailedSections(jobId);
      setSuccess(`Re-queued failed sections for ${jobId}.`);
      await loadHistory();
      if (expandedJobId === jobId) {
        setExpandedSegments(await listJobSegments(jobId));
      }
    } catch (err) {
      setError(formatApiErrorForUser(err));
    }
  };

  const handleCancel = async (job: GenerationJobOut) => {
    setError(null);
    setSuccess(null);
    try {
      await cancelJob(job.id);
      setSuccess(
        job.status === "queued"
          ? `Job ${job.id} cancelled.`
          : `Cancel requested for ${job.id}. Worker is stopping safely...`,
      );
      await loadHistory();
    } catch (err) {
      setError(`Cancellation failed: ${formatApiErrorForUser(err)}`);
    }
  };

  const handleRegen = async (jobId: string, segIdx: number) => {
    setError(null);
    setSuccess(null);
    try {
      await regenerateSegment(jobId, segIdx);
      setSuccess(`Queued section #${segIdx + 1} on job ${jobId} for regeneration.`);
      await loadHistory();
      if (expandedJobId === jobId) {
        setExpandedSegments(await listJobSegments(jobId));
      }
    } catch (err) {
      setError(formatApiErrorForUser(err));
    }
  };

  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const scriptMap = useMemo(() => new Map(scripts.map((s) => [s.id, s])), [scripts]);

  const filteredJobs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return jobs.filter((job) => {
      if (filterProject && job.project_id !== filterProject) return false;
      if (filterProfile && job.profile_id !== filterProfile) return false;
      if (filterStatus && job.status !== filterStatus) return false;
      if (q) {
        const scr = scriptMap.get(job.script_id);
        const prof = profileMap.get(job.profile_id);
        const hay = `${job.id} ${scr?.title || ""} ${prof?.display_name || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [jobs, filterProject, filterProfile, filterStatus, searchTerm, scriptMap, profileMap]);

  return (
    <div className="stack-lg">
      <section className="panel stack-md">
        <div className="row-between">
          <div>
            <h2 className="panel-title">Filter Generation Runs</h2>
            <p className="panel-desc">
              Every historical run remains bound to its exact voice profile and reference recording snapshot.
            </p>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => void loadHistory()}>
            Refresh History
          </button>
        </div>

        <div className="grid-4">
          <input
            className="input"
            placeholder="Search job ID, script, or voice..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <select className="select" value={filterProject} onChange={(e) => setFilterProject(e.target.value)}>
            <option value="">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select className="select" value={filterProfile} onChange={(e) => setFilterProfile(e.target.value)}>
            <option value="">All Voice Profiles</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.display_name} ({p.owner_label})
              </option>
            ))}
          </select>
          <select className="select" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
            <option value="">All Statuses</option>
            <option value="queued">Queued</option>
            <option value="running">Running</option>
            <option value="completed">Completed</option>
            <option value="partial_failed">Partial Failed</option>
            <option value="failed">Failed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </section>

      {error ? <ErrorBanner message={error} /> : null}
      {success ? <SuccessBanner message={success} /> : null}
      {loading ? <LoadingState message="Loading generation job history..." /> : null}

      {!loading ? (
        filteredJobs.length === 0 ? (
          <EmptyState
            title="No matching generation jobs"
            description="Adjust your filters or launch a new generation run in Voice Generation Studio."
          />
        ) : (
          <div className="stack-md">
            {filteredJobs.map((job) => {
              const prof = profileMap.get(job.profile_id);
              const proj = projectMap.get(job.project_id);
              const scr = scriptMap.get(job.script_id);
              const rec = prof?.recordings.find((r) => r.id === job.recording_id);
              const isExpanded = expandedJobId === job.id;

              return (
                <article key={job.id} className="panel stack-md">
                  <div className="row-between">
                    <div className="stack-sm" style={{ gap: 4 }}>
                      <div className="row-wrap">
                        <strong style={{ fontSize: "1rem" }}>{scr ? scr.title : job.script_id}</strong>
                        <StatusBadge status={job.status} />
                        <span className="badge badge-muted">{languageLabel(job.language)}</span>
                      </div>
                      <div className="field-hint row-wrap" style={{ gap: 12 }}>
                        <span className="mono">{job.id}</span>
                        <span>Project: {proj ? proj.name : job.project_id}</span>
                        <span>
                          <strong>Voice:</strong> {prof ? prof.display_name : job.profile_id}
                        </span>
                        <span>
                          <strong>Ref Snapshot:</strong> {rec ? rec.original_filename : job.recording_id}
                        </span>
                      </div>
                    </div>

                    <div className="row-wrap">
                      <Link href={`/generate?jobId=${encodeURIComponent(job.id)}`} className="btn btn-sm">
                        {isTerminalJobStatus(job.status) ? "Open in Studio" : "Resume Monitoring"}
                      </Link>
                      {!isTerminalJobStatus(job.status) ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          disabled={job.cancel_requested}
                          onClick={() => void handleCancel(job)}
                        >
                          <StopCircle size={14} />
                          <span>{job.cancel_requested ? "Cancelling..." : "Cancel"}</span>
                        </button>
                      ) : null}
                      {job.generated_audio ? (
                        <Link
                          href={`/exports?jobId=${encodeURIComponent(job.id)}`}
                          className="btn btn-sm btn-primary"
                        >
                          <FileAudio2 size={14} />
                          <span>Open Audio</span>
                        </Link>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => void toggleExpandJob(job.id)}
                      >
                        {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        <span>Sections ({job.total_segments})</span>
                      </button>
                    </div>
                  </div>

                  <div className="row-between field-hint">
                    <span>
                      Progress: {job.completed_segments}/{job.total_segments} completed
                      {job.failed_segments > 0 ? ` · ${job.failed_segments} failed` : ""} ({job.progress_percent}%)
                    </span>
                    <span>
                      {job.generated_audio
                        ? `Master Audio: ${formatDuration(job.generated_audio.duration_seconds)}`
                        : `Created: ${formatDateTime(job.created_at)}`}
                    </span>
                  </div>

                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${job.progress_percent}%` }} />
                  </div>

                  {isExpanded ? (
                    <div className="panel-elevated stack-sm">
                      <div className="row-between">
                        <strong style={{ fontSize: "0.9rem" }}>Section Breakdown</strong>
                        {job.failed_segments > 0 && isTerminalJobStatus(job.status) ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => void handleRetry(job.id)}
                          >
                            <RotateCcw size={13} />
                            <span>Retry Failed</span>
                          </button>
                        ) : null}
                      </div>

                      {loadingSegments ? (
                        <div className="field-hint">Loading sections...</div>
                      ) : (
                        expandedSegments.map((seg) => (
                          <div key={seg.id} className="panel stack-sm" style={{ padding: 12 }}>
                            <div className="row-between">
                              <div className="row-wrap">
                                <span className="mono" style={{ fontWeight: 700 }}>
                                  #{seg.segment_index + 1}
                                </span>
                                <StatusBadge status={seg.status} />
                                {seg.duration_seconds !== null ? (
                                  <span className="field-hint">{formatExactSeconds(seg.duration_seconds)}</span>
                                ) : null}
                              </div>
                              {!isCloudMode() ? (
                                <div className="row-wrap" style={{ gap: 6 }}>
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-primary"
                                    disabled={seg.status !== "completed"}
                                    onClick={() =>
                                      playTrack({
                                        src: getSegmentAudioUrl(job.id, seg.segment_index),
                                        title: `Section #${seg.segment_index + 1} — ${scr ? scr.title : job.id}`,
                                        subtitle: formatExactSeconds(seg.duration_seconds),
                                        profileName: prof ? prof.display_name : job.profile_id,
                                        recordingLabel: rec ? rec.original_filename : job.recording_id,
                                        jobId: job.id,
                                        segmentIndex: seg.segment_index,
                                      })
                                    }
                                  >
                                    <Play size={13} />
                                    <span>Play</span>
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    disabled={!isTerminalJobStatus(job.status)}
                                    onClick={() => void handleRegen(job.id, seg.segment_index)}
                                  >
                                    <RotateCcw size={13} />
                                    <span>Regenerate</span>
                                  </button>
                                </div>
                              ) : null}
                            </div>
                            <div className="telugu-text" style={{ fontSize: "0.9rem" }}>
                              {seg.text_chunk}
                            </div>
                            {seg.error_message ? (
                              <div className="field-hint" style={{ color: "var(--rose)" }}>
                                {seg.error_message}
                              </div>
                            ) : null}
                          </div>
                        ))
                      )}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )
      ) : null}
    </div>
  );
}
