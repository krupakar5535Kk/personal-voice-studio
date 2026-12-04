"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Archive, AudioWaveform, FileText, FolderKanban, Mic2, Plus } from "lucide-react";
import {
  archiveProject,
  createProject,
  formatApiErrorForUser,
  listJobs,
  listProfiles,
  listProjects,
  listScripts,
  updateProject,
} from "@/lib/api";
import { formatDateTime, formatDuration, languageLabel } from "@/lib/format";
import { EmptyState, ErrorBanner, LoadingState, SuccessBanner } from "@/components/StateBoxes";
import { StatusBadge } from "@/components/StatusBadge";
import type { GenerationJobOut, ProjectOut, ScriptOut, TtsLanguage, VoiceProfileOut } from "@/types/api";

function ProjectsContent() {
  const searchParams = useSearchParams();
  const [projects, setProjects] = useState<ProjectOut[]>([]);
  const [profiles, setProfiles] = useState<VoiceProfileOut[]>([]);
  const [scripts, setScripts] = useState<ScriptOut[]>([]);
  const [jobs, setJobs] = useState<GenerationJobOut[]>([]);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newDefaultProfile, setNewDefaultProfile] = useState("");
  const [newDefaultLang, setNewDefaultLang] = useState<TtsLanguage>("en");
  const [creating, setCreating] = useState(false);

  // Edit state
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editDefaultProfile, setEditDefaultProfile] = useState("");
  const [editDefaultLang, setEditDefaultLang] = useState<TtsLanguage>("en");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (searchParams.get("action") === "create") {
      setShowCreate(true);
    }
  }, [searchParams]);

  const selectedProject = projects.find((p) => p.id === selectedId) || null;

  const hydrateProjectForm = (proj: ProjectOut | null) => {
    if (!proj) return;
    setEditName(proj.name);
    setEditDesc(proj.description);
    setEditDefaultProfile(proj.default_profile_id || "");
    setEditDefaultLang(proj.default_language === "te" ? "te" : "en");
  };

  const loadData = useCallback(
    async (preferProjectId?: string | null) => {
      setLoading(true);
      setError(null);
      try {
        const [projList, profList, scriptList, jobList] = await Promise.all([
          listProjects(includeArchived),
          listProfiles(true),
          listScripts(),
          listJobs(),
        ]);
        setProjects(projList);
        setProfiles(profList);
        setScripts(scriptList);
        setJobs(jobList);

        const targetId =
          (preferProjectId && projList.find((p) => p.id === preferProjectId)?.id) ||
          (selectedId && projList.find((p) => p.id === selectedId)?.id) ||
          projList[0]?.id ||
          null;
        setSelectedId(targetId);
        hydrateProjectForm(projList.find((p) => p.id === targetId) || null);
      } catch (err) {
        setError(formatApiErrorForUser(err));
      } finally {
        setLoading(false);
      }
    },
    [includeArchived, selectedId],
  );

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [includeArchived]);

  const handleSelectProject = (proj: ProjectOut) => {
    setSelectedId(proj.id);
    setError(null);
    setSuccess(null);
    hydrateProjectForm(proj);
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    setSuccess(null);
    try {
      const created = await createProject({
        name: newName,
        description: newDesc,
        default_profile_id: newDefaultProfile || null,
        default_language: newDefaultLang,
      });
      setShowCreate(false);
      setNewName("");
      setNewDesc("");
      setNewDefaultProfile("");
      setSuccess(`Created project "${created.name}" (${created.id}).`);
      await loadData(created.id);
    } catch (err) {
      setError(formatApiErrorForUser(err));
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await updateProject(selectedProject.id, {
        name: editName,
        description: editDesc,
        default_profile_id: editDefaultProfile || null,
        default_language: editDefaultLang,
      });
      setSuccess(`Saved changes to "${updated.name}".`);
      await loadData(updated.id);
    } catch (err) {
      setError(formatApiErrorForUser(err));
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveProject = async () => {
    if (!selectedProject) return;
    if (!window.confirm(`Archive project "${selectedProject.name}"? Scripts and historical audio remain readable.`)) {
      return;
    }
    setError(null);
    setSuccess(null);
    try {
      await archiveProject(selectedProject.id);
      setSuccess(`Archived project "${selectedProject.name}".`);
      await loadData(null);
    } catch (err) {
      setError(formatApiErrorForUser(err));
    }
  };

  const profileMap = new Map(profiles.map((p) => [p.id, p]));
  const activeProfiles = profiles.filter((p) => p.status !== "archived");

  const projectScripts = selectedProject ? scripts.filter((s) => s.project_id === selectedProject.id) : [];
  const projectJobs = selectedProject ? jobs.filter((j) => j.project_id === selectedProject.id) : [];
  const usedProfileIds = Array.from(
    new Set(
      [
        selectedProject?.default_profile_id,
        ...projectJobs.map((j) => j.profile_id),
      ].filter((id): id is string => Boolean(id)),
    ),
  );

  return (
    <div className="stack-lg">
      <div className="row-between">
        <div className="row-wrap">
          <button type="button" className="btn btn-primary" onClick={() => setShowCreate(true)}>
            <Plus size={16} />
            <span>New Project</span>
          </button>
          <label className="row-wrap" style={{ fontSize: "0.86rem", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
            />
            <span>Show archived projects</span>
          </label>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => void loadData(selectedId)}>
          Refresh Projects
        </button>
      </div>

      {error ? <ErrorBanner message={error} /> : null}
      {success ? <SuccessBanner message={success} /> : null}
      {loading ? <LoadingState message="Loading projects..." /> : null}

      {!loading ? (
        <div className="grid-profiles">
          <aside className="panel stack-sm">
            <h2 className="panel-title">Projects ({projects.length})</h2>
            {projects.length === 0 ? (
              <EmptyState
                title="No projects yet"
                description="Create your first project to organize scripts, profiles, and generation runs."
              />
            ) : (
              projects.map((proj) => {
                const countScripts = scripts.filter((s) => s.project_id === proj.id).length;
                const countJobs = jobs.filter((j) => j.project_id === proj.id).length;
                return (
                  <button
                    key={proj.id}
                    type="button"
                    className={`list-card stack-sm ${proj.id === selectedId ? "selected" : ""}`}
                    onClick={() => handleSelectProject(proj)}
                  >
                    <div className="row-between">
                      <strong>{proj.name}</strong>
                      <StatusBadge status={proj.status} />
                    </div>
                    <div className="field-hint">
                      {countScripts} scripts · {countJobs} jobs · {languageLabel(proj.default_language)}
                    </div>
                  </button>
                );
              })
            )}
          </aside>

          <div className="stack-lg">
            {!selectedProject ? (
              <EmptyState
                title="Select or create a project"
                description="Inspect scripts, linked voice profiles, and job history for any project."
              />
            ) : (
              <>
                <section className="panel stack-md">
                  <div className="row-between">
                    <div className="row-wrap">
                      <FolderKanban size={18} />
                      <h2 className="panel-title">{selectedProject.name}</h2>
                      <StatusBadge status={selectedProject.status} />
                    </div>
                    <div className="row-wrap">
                      {selectedProject.status !== "archived" ? (
                        <Link
                          href={`/generate?projectId=${encodeURIComponent(selectedProject.id)}`}
                          className="btn btn-sm btn-primary"
                        >
                          <AudioWaveform size={14} />
                          <span>Generate Speech</span>
                        </Link>
                      ) : null}
                      {selectedProject.status !== "archived" ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={() => void handleArchiveProject()}
                        >
                          <Archive size={14} />
                          <span>Archive Project</span>
                        </button>
                      ) : null}
                    </div>
                  </div>

                  <form className="stack-md" onSubmit={(e) => void handleUpdateProject(e)}>
                    <div className="grid-2">
                      <label className="field">
                        <span className="field-label">Project Name</span>
                        <input
                          className="input"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          required
                          disabled={selectedProject.status === "archived"}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Default TTS Language</span>
                        <select
                          className="select"
                          value={editDefaultLang}
                          onChange={(e) => setEditDefaultLang(e.target.value as TtsLanguage)}
                          disabled={selectedProject.status === "archived"}
                        >
                          <option value="en">English (en)</option>
                          <option value="te">Telugu (te)</option>
                        </select>
                      </label>
                    </div>

                    <div className="grid-2">
                      <label className="field">
                        <span className="field-label">Default Voice Profile</span>
                        <select
                          className="select"
                          value={editDefaultProfile}
                          onChange={(e) => setEditDefaultProfile(e.target.value)}
                          disabled={selectedProject.status === "archived"}
                        >
                          <option value="">No default assigned</option>
                          {activeProfiles.map((prof) => (
                            <option key={prof.id} value={prof.id}>
                              {prof.display_name} ({prof.owner_label})
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        <span className="field-label">Description</span>
                        <input
                          className="input"
                          value={editDesc}
                          onChange={(e) => setEditDesc(e.target.value)}
                          disabled={selectedProject.status === "archived"}
                        />
                      </label>
                    </div>

                    <div className="row-between">
                      <span className="mono field-hint">
                        ID: {selectedProject.id} · Updated {formatDateTime(selectedProject.updated_at)}
                      </span>
                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={saving || selectedProject.status === "archived"}
                      >
                        {saving ? "Saving..." : "Save Project Settings"}
                      </button>
                    </div>
                  </form>
                </section>

                {/* Associated Voice Profiles */}
                <section className="panel stack-sm">
                  <h3 className="panel-title">Associated Voice Profiles ({usedProfileIds.length})</h3>
                  {usedProfileIds.length === 0 ? (
                    <div className="field-hint">No voice profiles linked to this project yet.</div>
                  ) : (
                    <div className="row-wrap">
                      {usedProfileIds.map((pid) => {
                        const prof = profileMap.get(pid);
                        return (
                          <Link
                            key={pid}
                            href="/profiles"
                            className="panel-elevated row-wrap"
                            style={{ padding: "8px 12px" }}
                          >
                            <Mic2 size={14} />
                            <span>{prof ? `${prof.display_name} (${prof.owner_label})` : pid}</span>
                            {selectedProject.default_profile_id === pid ? (
                              <span className="badge badge-info">Default</span>
                            ) : null}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </section>

                <div className="grid-2">
                  {/* Project Scripts */}
                  <section className="panel stack-sm">
                    <div className="row-between">
                      <h3 className="panel-title">Project Scripts ({projectScripts.length})</h3>
                      <Link
                        href={`/scripts?projectId=${encodeURIComponent(selectedProject.id)}`}
                        className="btn btn-sm"
                      >
                        <FileText size={14} />
                        <span>Open in Script Studio</span>
                      </Link>
                    </div>
                    {projectScripts.length === 0 ? (
                      <div className="field-hint">No scripts created under this project yet.</div>
                    ) : (
                      projectScripts.map((scr) => (
                        <div key={scr.id} className="panel-elevated row-between">
                          <div>
                            <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>{scr.title}</div>
                            <div className="field-hint">{languageLabel(scr.language)}</div>
                          </div>
                          <Link
                            href={`/scripts?projectId=${encodeURIComponent(selectedProject.id)}&scriptId=${encodeURIComponent(scr.id)}`}
                            className="btn btn-sm"
                          >
                            Edit
                          </Link>
                        </div>
                      ))
                    )}
                  </section>

                  {/* Project Generation Jobs */}
                  <section className="panel stack-sm">
                    <h3 className="panel-title">Project Generation Jobs ({projectJobs.length})</h3>
                    {projectJobs.length === 0 ? (
                      <div className="field-hint">No generation runs submitted inside this project yet.</div>
                    ) : (
                      projectJobs.map((job) => {
                        const prof = profileMap.get(job.profile_id);
                        return (
                          <div key={job.id} className="panel-elevated stack-sm">
                            <div className="row-between">
                              <span className="mono" style={{ fontSize: "0.82rem" }}>
                                {job.id}
                              </span>
                              <StatusBadge status={job.status} />
                            </div>
                            <div className="field-hint">
                              Voice: {prof ? prof.display_name : job.profile_id} · {job.completed_segments}/
                              {job.total_segments} sections
                              {job.generated_audio ? ` · ${formatDuration(job.generated_audio.duration_seconds)}` : ""}
                            </div>
                            <div className="row-wrap">
                              <Link
                                href={`/generate?jobId=${encodeURIComponent(job.id)}`}
                                className="btn btn-sm"
                              >
                                Monitor / Sections
                              </Link>
                              {job.generated_audio ? (
                                <Link
                                  href={`/exports?jobId=${encodeURIComponent(job.id)}`}
                                  className="btn btn-sm btn-primary"
                                >
                                  Open Audio
                                </Link>
                              ) : null}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </section>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}

      {showCreate ? (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Create project">
          <div className="modal-card stack-md">
            <div className="row-between">
              <h2 className="panel-title">Create New Project</h2>
              <button type="button" className="btn btn-sm" onClick={() => setShowCreate(false)}>
                Close
              </button>
            </div>
            <form className="stack-md" onSubmit={(e) => void handleCreateProject(e)}>
              <label className="field">
                <span className="field-label">Project Name</span>
                <input
                  className="input"
                  placeholder="e.g., Telugu Audiobook Series"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  required
                />
              </label>

              <label className="field">
                <span className="field-label">Description</span>
                <textarea
                  className="textarea"
                  style={{ minHeight: 72 }}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                />
              </label>

              <div className="grid-2">
                <label className="field">
                  <span className="field-label">Default Voice Profile (optional)</span>
                  <select
                    className="select"
                    value={newDefaultProfile}
                    onChange={(e) => setNewDefaultProfile(e.target.value)}
                  >
                    <option value="">Select later</option>
                    {activeProfiles.map((prof) => (
                      <option key={prof.id} value={prof.id}>
                        {prof.display_name} ({prof.owner_label})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span className="field-label">Default TTS Language</span>
                  <select
                    className="select"
                    value={newDefaultLang}
                    onChange={(e) => setNewDefaultLang(e.target.value as TtsLanguage)}
                  >
                    <option value="en">English (en)</option>
                    <option value="te">Telugu (te)</option>
                  </select>
                </label>
              </div>

              <div className="row-between">
                <button type="button" className="btn" onClick={() => setShowCreate(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={creating}>
                  {creating ? "Creating..." : "Create Project"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function ProjectsPage() {
  return (
    <Suspense fallback={<LoadingState message="Loading My Projects..." />}>
      <ProjectsContent />
    </Suspense>
  );
}
