"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  AudioWaveform,
  FileAudio2,
  FileText,
  FolderKanban,
  Mic2,
  Play,
  Plus,
} from "lucide-react";
import {
  formatApiErrorForUser,
  listJobs,
  listProfiles,
  listProjects,
  listScripts,
  resolvePlayableJobAudioUrl,
} from "@/lib/api";
import { formatDateTime, formatDuration, languageLabel } from "@/lib/format";
import { useStudio } from "@/context/StudioContext";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState, ErrorBanner, LoadingState } from "@/components/StateBoxes";
import type { GenerationJobOut, ProjectOut, ScriptOut, VoiceProfileOut } from "@/types/api";

export default function DashboardPage() {
  const { playTrack } = useStudio();
  const [profiles, setProfiles] = useState<VoiceProfileOut[]>([]);
  const [projects, setProjects] = useState<ProjectOut[]>([]);
  const [scripts, setScripts] = useState<ScriptOut[]>([]);
  const [jobs, setJobs] = useState<GenerationJobOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [profs, projs, scrs, jobList] = await Promise.all([
        listProfiles(false),
        listProjects(false),
        listScripts(),
        listJobs(),
      ]);
      setProfiles(profs);
      setProjects(projs);
      setScripts(scrs);
      setJobs(jobList);
    } catch (err) {
      setError(formatApiErrorForUser(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const activeReadyProfiles = profiles.filter((p) => p.status === "active" && p.active_recording_id);
  const activeJobs = jobs.filter((j) => j.status === "queued" || j.status === "running");
  const audioReadyJobs = jobs.filter((j) => j.generated_audio !== null);

  const profileMap = new Map(profiles.map((p) => [p.id, p]));
  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const scriptMap = new Map(scripts.map((s) => [s.id, s]));

  return (
    <div className="stack-lg">
      {error ? <ErrorBanner title="Dashboard Load Failed" message={error} onRetry={() => void loadDashboard()} /> : null}

      <section className="grid-4" aria-label="Studio KPI summary">
        <div className="stat-card">
          <div className="stat-label">Total Voice Profiles</div>
          <div className="stat-value">{profiles.length}</div>
          <div className="stat-hint">{activeReadyProfiles.length} active with reference audio</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Projects & Scripts</div>
          <div className="stat-value">{projects.length}</div>
          <div className="stat-hint">{scripts.length} saved scripts (EN / TE / Mixed)</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Generation Jobs</div>
          <div className="stat-value">{jobs.length}</div>
          <div className="stat-hint">
            {activeJobs.length > 0 ? `${activeJobs.length} currently queued or running` : "Worker idle"}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Completed Audio Masters</div>
          <div className="stat-value">{audioReadyJobs.length}</div>
          <div className="stat-hint">24 kHz Mono WAV · MP3 · SRT</div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Quick Studio Actions</h2>
            <p className="panel-desc">Jump straight into voice setup, script editing, or long-form speech generation.</p>
          </div>
        </div>
        <div className="row-wrap">
          <Link href="/generate" className="btn btn-primary">
            <AudioWaveform size={16} />
            <span>Open Voice Generation Studio</span>
          </Link>
          <Link href="/profiles?action=create" className="btn">
            <Mic2 size={16} />
            <span>Create Voice Profile</span>
          </Link>
          <Link href="/projects?action=create" className="btn">
            <FolderKanban size={16} />
            <span>Create Project</span>
          </Link>
          <Link href="/scripts" className="btn">
            <FileText size={16} />
            <span>Open Script Studio</span>
          </Link>
        </div>
      </section>

      {loading ? <LoadingState message="Loading live profiles, projects, and generation jobs..." /> : null}

      {!loading ? (
        <div className="grid-2">
          <section className="panel stack-md">
            <div className="row-between">
              <div>
                <h2 className="panel-title">Recent Generation Jobs</h2>
                <p className="panel-desc">Live progress and voice provenance across runs</p>
              </div>
              <Link href="/history" className="btn btn-sm">
                <span>All History</span>
                <ArrowRight size={14} />
              </Link>
            </div>

            {jobs.length === 0 ? (
              <EmptyState
                title="No generation jobs yet"
                description="Prepare a voice profile with reference audio and launch your first synthesis run."
                action={
                  <Link href="/generate" className="btn btn-sm btn-primary">
                    <Plus size={14} />
                    <span>Start Generation</span>
                  </Link>
                }
              />
            ) : (
              <div className="stack-sm">
                {jobs.slice(0, 5).map((job) => {
                  const prof = profileMap.get(job.profile_id);
                  const scr = scriptMap.get(job.script_id);
                  return (
                    <div key={job.id} className="panel-elevated stack-sm">
                      <div className="row-between">
                        <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>
                          {scr ? scr.title : job.script_id}
                        </div>
                        <StatusBadge status={job.status} />
                      </div>
                      <div className="field-hint row-wrap" style={{ gap: 10 }}>
                        <span>Voice: {prof ? prof.display_name : job.profile_id}</span>
                        <span>Lang: {languageLabel(job.language)}</span>
                        <span>
                          Sections: {job.completed_segments}/{job.total_segments} ({job.progress_percent}%)
                        </span>
                      </div>
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${job.progress_percent}%` }} />
                      </div>
                      <div className="row-between">
                        <span className="field-hint">{formatDateTime(job.created_at)}</span>
                        <Link href={`/generate?jobId=${encodeURIComponent(job.id)}`} className="btn btn-sm">
                          <span>Inspect Job</span>
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="panel stack-md">
            <div className="row-between">
              <div>
                <h2 className="panel-title">Recent Generated Audio</h2>
                <p className="panel-desc">Listen to stitched outputs or open full export tools</p>
              </div>
              <Link href="/exports" className="btn btn-sm">
                <FileAudio2 size={14} />
                <span>Exports Center</span>
              </Link>
            </div>

            {audioReadyJobs.length === 0 ? (
              <EmptyState
                title="No completed audio yet"
                description="Once a generation job completes stitching, WAV, MP3, and SRT files appear here."
              />
            ) : (
              <div className="stack-sm">
                {audioReadyJobs.slice(0, 5).map((job) => {
                  const prof = profileMap.get(job.profile_id);
                  const scr = scriptMap.get(job.script_id);
                  const rec = prof?.recordings.find((r) => r.id === job.recording_id);
                  const audio = job.generated_audio!;
                  return (
                    <div key={job.id} className="panel-elevated row-between">
                      <div className="stack-sm" style={{ gap: 4 }}>
                        <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>
                          {scr ? scr.title : job.id}
                        </div>
                        <div className="field-hint">
                          {prof ? prof.display_name : job.profile_id} · {formatDuration(audio.duration_seconds)} ·{" "}
                          {audio.sample_rate} Hz
                        </div>
                      </div>
                      <div className="row-wrap" style={{ gap: 8 }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => {
                            void resolvePlayableJobAudioUrl(job.id, audio)
                              .then((src) =>
                                playTrack({
                                  src,
                                  title: scr ? `${scr.title} (Master Audio)` : `Job ${job.id}`,
                                  subtitle: `${languageLabel(job.language)} · ${formatDuration(audio.duration_seconds)}`,
                                  profileName: prof ? prof.display_name : job.profile_id,
                                  recordingLabel: rec ? rec.original_filename : job.recording_id,
                                  jobId: job.id,
                                  segmentIndex: null,
                                }),
                              )
                              .catch((err) => setError(formatApiErrorForUser(err)));
                          }}
                        >
                          <Play size={14} />
                          <span>Play</span>
                        </button>
                        <Link href={`/exports?jobId=${encodeURIComponent(job.id)}`} className="btn btn-sm">
                          <span>Export</span>
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : null}

      {!loading ? (
        <section className="panel stack-md">
          <div className="row-between">
            <div>
              <h2 className="panel-title">Recent Projects</h2>
              <p className="panel-desc">Active production containers organized by default voice & language</p>
            </div>
            <Link href="/projects" className="btn btn-sm">
              <span>Manage Projects</span>
              <ArrowRight size={14} />
            </Link>
          </div>

          {projects.length === 0 ? (
            <EmptyState
              title="No projects created yet"
              description="Create a project to organize Telugu, English, and bilingual scripts."
              action={
                <Link href="/projects" className="btn btn-sm">
                  <Plus size={14} />
                  <span>New Project</span>
                </Link>
              }
            />
          ) : (
            <div className="grid-3">
              {projects.slice(0, 6).map((proj) => {
                const defProf = proj.default_profile_id ? profileMap.get(proj.default_profile_id) : null;
                const projScripts = scripts.filter((s) => s.project_id === proj.id).length;
                const projJobs = jobs.filter((j) => j.project_id === proj.id).length;
                return (
                  <div key={proj.id} className="panel-elevated stack-sm">
                    <div className="row-between">
                      <div style={{ fontWeight: 700 }}>{proj.name}</div>
                      <StatusBadge status={proj.status} />
                    </div>
                    <div className="field-hint">{proj.description || "No description"}</div>
                    <div className="field-hint">
                      Default Voice: {defProf ? defProf.display_name : "Unassigned"} ·{" "}
                      {languageLabel(proj.default_language)}
                    </div>
                    <div className="row-between" style={{ marginTop: 4 }}>
                      <span className="field-hint">
                        {projScripts} scripts · {projJobs} jobs
                      </span>
                      <Link
                        href={`/generate?projectId=${encodeURIComponent(proj.id)}`}
                        className="btn btn-sm"
                      >
                        <span>Open</span>
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
