"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { FileAudio2, Play } from "lucide-react";
import {
  formatApiErrorForUser,
  getJobExportUrl,
  getSegmentAudioUrl,
  listJobs,
  listJobSegments,
  listProfiles,
  listProjects,
  listScripts,
  resolvePlayableJobAudioUrl,
} from "@/lib/api";
import { isCloudMode } from "@/lib/supabaseClient";
import { formatDateTime, formatDuration, formatExactSeconds, languageLabel } from "@/lib/format";
import { ExportButtons } from "@/components/ExportButtons";
import { EmptyState, ErrorBanner, LoadingState } from "@/components/StateBoxes";
import { StatusBadge } from "@/components/StatusBadge";
import { StudioAudioPlayer } from "@/components/StudioAudioPlayer";
import type {
  GenerationJobOut,
  GenerationSegmentOut,
  ProjectOut,
  ScriptOut,
  VoiceProfileOut,
} from "@/types/api";

function ExportsContent() {
  const searchParams = useSearchParams();
  const [jobs, setJobs] = useState<GenerationJobOut[]>([]);
  const [profiles, setProfiles] = useState<VoiceProfileOut[]>([]);
  const [projects, setProjects] = useState<ProjectOut[]>([]);
  const [scripts, setScripts] = useState<ScriptOut[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [segments, setSegments] = useState<GenerationSegmentOut[]>([]);
  const [activeSegmentIndex, setActiveSegmentIndex] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [jobList, profList, projList, scriptList] = await Promise.all([
        listJobs(),
        listProfiles(true),
        listProjects(true),
        listScripts(),
      ]);
      const completedWithAudio = jobList.filter((j) => j.generated_audio !== null);
      setJobs(completedWithAudio);
      setProfiles(profList);
      setProjects(projList);
      setScripts(scriptList);

      const qpJob = searchParams.get("jobId");
      const chosenId =
        (qpJob && completedWithAudio.find((j) => j.id === qpJob)?.id) ||
        (selectedJobId && completedWithAudio.find((j) => j.id === selectedJobId)?.id) ||
        completedWithAudio[0]?.id ||
        null;

      setSelectedJobId(chosenId);
      setActiveSegmentIndex(null);
      if (chosenId) {
        const segs = await listJobSegments(chosenId);
        setSegments(segs);
      } else {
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
    void loadData();
  }, [loadData]);

  const handleSelectJob = async (jobId: string) => {
    setSelectedJobId(jobId);
    setActiveSegmentIndex(null);
    setError(null);
    try {
      const segs = await listJobSegments(jobId);
      setSegments(segs);
    } catch (err) {
      setError(formatApiErrorForUser(err));
    }
  };

  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const scriptMap = useMemo(() => new Map(scripts.map((s) => [s.id, s])), [scripts]);

  const selectedJob = jobs.find((j) => j.id === selectedJobId) || null;
  const selectedProfile = selectedJob ? profileMap.get(selectedJob.profile_id) || null : null;
  const selectedRecording =
    selectedJob && selectedProfile
      ? selectedProfile.recordings.find((r) => r.id === selectedJob.recording_id) || null
      : null;
  const selectedProject = selectedJob ? projectMap.get(selectedJob.project_id) || null : null;
  const selectedScript = selectedJob ? scriptMap.get(selectedJob.script_id) || null : null;

  const cloud = isCloudMode();
  const [cloudMasterUrl, setCloudMasterUrl] = useState<string>("");

  useEffect(() => {
    if (!cloud || !selectedJob?.generated_audio) {
      setCloudMasterUrl("");
      return;
    }
    let active = true;
    void resolvePlayableJobAudioUrl(selectedJob.id, selectedJob.generated_audio)
      .then((url) => {
        if (active) setCloudMasterUrl(url);
      })
      .catch(() => {
        if (active) setCloudMasterUrl("");
      });
    return () => {
      active = false;
    };
  }, [cloud, selectedJob]);

  const activePlayerSrc = selectedJob
    ? activeSegmentIndex !== null
      ? getSegmentAudioUrl(selectedJob.id, activeSegmentIndex)
      : cloud
        ? cloudMasterUrl
        : getJobExportUrl(selectedJob.id, "wav")
    : "";

  const activePlayerTitle = selectedJob
    ? activeSegmentIndex !== null
      ? `Section #${activeSegmentIndex + 1} — ${selectedScript ? selectedScript.title : selectedJob.id}`
      : `Master Stitched WAV — ${selectedScript ? selectedScript.title : selectedJob.id}`
    : "";

  return (
    <div className="stack-lg">
      {error ? <ErrorBanner message={error} onRetry={() => void loadData()} /> : null}
      {loading ? <LoadingState message="Loading completed audio masters and exports..." /> : null}

      {!loading ? (
        jobs.length === 0 ? (
          <EmptyState
            title="No completed audio masters available yet"
            description="Complete a voice generation job first. Export buttons (WAV, MP3, SRT) only appear once real backend artifacts exist."
          />
        ) : (
          <div className="grid-profiles">
            <aside className="panel stack-sm" aria-label="Completed audio masters">
              <div className="row-between">
                <h2 className="panel-title">Completed Masters ({jobs.length})</h2>
                <button type="button" className="btn btn-sm" onClick={() => void loadData()}>
                  Refresh
                </button>
              </div>
              {jobs.map((job) => {
                const prof = profileMap.get(job.profile_id);
                const scr = scriptMap.get(job.script_id);
                return (
                  <button
                    key={job.id}
                    type="button"
                    className={`list-card stack-sm ${job.id === selectedJobId ? "selected" : ""}`}
                    onClick={() => void handleSelectJob(job.id)}
                  >
                    <div className="row-between">
                      <strong>{scr ? scr.title : job.id}</strong>
                      <StatusBadge status={job.status} />
                    </div>
                    <div className="field-hint">
                      Voice: {prof ? prof.display_name : job.profile_id} ·{" "}
                      {formatDuration(job.generated_audio?.duration_seconds)}
                    </div>
                    <div className="field-hint">{formatDateTime(job.completed_at || job.created_at)}</div>
                  </button>
                );
              })}
            </aside>

            <div className="stack-lg">
              {selectedJob && selectedJob.generated_audio ? (
                <>
                  <section className="panel stack-md">
                    <div className="row-between">
                      <div className="row-wrap">
                        <FileAudio2 size={18} />
                        <h2 className="panel-title">
                          {selectedScript ? selectedScript.title : selectedJob.id}
                        </h2>
                        <StatusBadge status={selectedJob.status} />
                      </div>
                      {activeSegmentIndex !== null ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => setActiveSegmentIndex(null)}
                        >
                          Switch Back to Master WAV
                        </button>
                      ) : null}
                    </div>

                    <div className="field-hint row-wrap" style={{ gap: 14 }}>
                      <span>
                        <strong>Project:</strong> {selectedProject ? selectedProject.name : selectedJob.project_id}
                      </span>
                      <span>
                        <strong>Voice Profile:</strong>{" "}
                        {selectedProfile ? selectedProfile.display_name : selectedJob.profile_id}
                      </span>
                      <span>
                        <strong>Reference Recording:</strong>{" "}
                        {selectedRecording ? selectedRecording.original_filename : selectedJob.recording_id}
                      </span>
                      <span>
                        <strong>Language:</strong> {languageLabel(selectedJob.language)}
                      </span>
                    </div>

                    <StudioAudioPlayer
                      src={activePlayerSrc}
                      title={activePlayerTitle}
                      subtitle={
                        activeSegmentIndex !== null
                          ? `Individual section preview (pause: ${selectedJob.pause_ms} ms between sections)`
                          : `${formatDuration(selectedJob.generated_audio.duration_seconds)} · ${selectedJob.generated_audio.sample_rate} Hz Mono · RMS ${selectedJob.generated_audio.rms_dbfs ?? "—"} dBFS · Peak ${selectedJob.generated_audio.peak_amplitude ?? "—"}`
                      }
                      profileName={selectedProfile ? selectedProfile.display_name : selectedJob.profile_id}
                      recordingLabel={
                        selectedRecording ? selectedRecording.original_filename : selectedJob.recording_id
                      }
                    />

                    <div className="panel-elevated stack-sm">
                      <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>Export Final Audio & Subtitles</div>
                      <ExportButtons jobId={selectedJob.id} generatedAudio={selectedJob.generated_audio} />
                    </div>
                  </section>

                  <section className="panel stack-sm">
                    <h3 className="panel-title">Individual Section Audition ({segments.length})</h3>
                    {segments.map((seg) => (
                      <div
                        key={seg.id}
                        className={`panel-elevated row-between ${
                          activeSegmentIndex === seg.segment_index ? "selected" : ""
                        }`}
                      >
                        <div style={{ flex: 1, minWidth: 200 }}>
                          <div className="row-wrap">
                            <strong className="mono">Section #{seg.segment_index + 1}</strong>
                            <StatusBadge status={seg.status} />
                            <span className="field-hint">{formatExactSeconds(seg.duration_seconds)}</span>
                          </div>
                          <div className="telugu-text field-hint" style={{ marginTop: 4 }}>
                            {seg.text_chunk}
                          </div>
                        </div>
                        {!cloud ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={seg.status !== "completed"}
                            onClick={() => setActiveSegmentIndex(seg.segment_index)}
                          >
                            <Play size={13} />
                            <span>Play in Console</span>
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </section>
                </>
              ) : null}
            </div>
          </div>
        )
      ) : null}
    </div>
  );
}

export default function ExportsPage() {
  return (
    <Suspense fallback={<LoadingState message="Loading Audio and Exports..." />}>
      <ExportsContent />
    </Suspense>
  );
}
