"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AudioWaveform, Check, FileText, Plus, Sparkles, Trash2 } from "lucide-react";
import {
  cleanupScript,
  createScript,
  deleteScript,
  formatApiErrorForUser,
  listProjects,
  listScripts,
  updateScript,
} from "@/lib/api";
import { analyzeScriptText, formatDateTime, languageLabel } from "@/lib/format";
import { EmptyState, ErrorBanner, InfoBanner, LoadingState, SuccessBanner } from "@/components/StateBoxes";
import { StatusBadge } from "@/components/StatusBadge";
import type {
  CleanupMode,
  ProjectOut,
  ScriptCleanupResponse,
  ScriptLanguage,
  ScriptOut,
  TextSource,
} from "@/types/api";

function ScriptsContent() {
  const searchParams = useSearchParams();
  const [projects, setProjects] = useState<ProjectOut[]>([]);
  const [scripts, setScripts] = useState<ScriptOut[]>([]);
  const [filterProjectId, setFilterProjectId] = useState<string>("");
  const [selectedScriptId, setSelectedScriptId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Create Script modal
  const [showCreate, setShowCreate] = useState(false);
  const [newProjectId, setNewProjectId] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newLang, setNewLang] = useState<ScriptLanguage>("en");
  const [newOriginalText, setNewOriginalText] = useState("");
  const [creating, setCreating] = useState(false);

  // Selected Script Editor state
  const [editTitle, setEditTitle] = useState("");
  const [editLang, setEditLang] = useState<ScriptLanguage>("en");
  const [editText, setEditText] = useState("");
  const [saving, setSaving] = useState(false);
  const [previewChunkChars, setPreviewChunkChars] = useState(2000);

  // Cleanup preview state
  const [cleanupMode, setCleanupMode] = useState<CleanupMode>("cleanup");
  const [cleanupSource, setCleanupSource] = useState<TextSource>("edited");
  const [cleanupPreview, setCleanupPreview] = useState<ScriptCleanupResponse | null>(null);
  const [runningCleanup, setRunningCleanup] = useState(false);

  const selectedScript = scripts.find((s) => s.id === selectedScriptId) || null;

  const hydrateEditor = (script: ScriptOut | null) => {
    if (!script) return;
    setEditTitle(script.title);
    const l = script.language;
    setEditLang(l === "en" || l === "te" || l === "mixed" ? l : "en");
    setEditText(script.edited_text);
    setCleanupPreview(null);
  };

  const loadData = useCallback(
    async (preferScriptId?: string | null) => {
      setLoading(true);
      setError(null);
      try {
        const [projList, scriptList] = await Promise.all([
          listProjects(false),
          listScripts(filterProjectId || undefined),
        ]);
        setProjects(projList);
        setScripts(scriptList);
        if (!newProjectId && projList.length > 0) {
          setNewProjectId(projList[0].id);
        }
        const targetId =
          (preferScriptId && scriptList.find((s) => s.id === preferScriptId)?.id) ||
          (selectedScriptId && scriptList.find((s) => s.id === selectedScriptId)?.id) ||
          scriptList[0]?.id ||
          null;
        setSelectedScriptId(targetId);
        hydrateEditor(scriptList.find((s) => s.id === targetId) || null);
      } catch (err) {
        setError(formatApiErrorForUser(err));
      } finally {
        setLoading(false);
      }
    },
    [filterProjectId, newProjectId, selectedScriptId],
  );

  useEffect(() => {
    const qpProject = searchParams.get("projectId");
    const qpScript = searchParams.get("scriptId");
    if (qpProject) setFilterProjectId(qpProject);
    void loadData(qpScript);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterProjectId]);

  const handleSelectScript = (scr: ScriptOut) => {
    setSelectedScriptId(scr.id);
    setError(null);
    setSuccess(null);
    hydrateEditor(scr);
  };

  const handleCreateScript = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!newProjectId) {
      setError("Create or select a project first.");
      return;
    }
    setCreating(true);
    try {
      const created = await createScript({
        project_id: newProjectId,
        title: newTitle,
        language: newLang,
        original_text: newOriginalText,
      });
      setShowCreate(false);
      setNewTitle("");
      setNewOriginalText("");
      setSuccess(`Created script "${created.title}" (${created.id}). Original text preserved verbatim.`);
      await loadData(created.id);
    } catch (err) {
      setError(formatApiErrorForUser(err));
    } finally {
      setCreating(false);
    }
  };

  const handleSaveEdited = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedScript) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await updateScript(selectedScript.id, {
        title: editTitle,
        language: editLang,
        edited_text: editText,
      });
      setSuccess(`Saved edited script "${updated.title}". Original verbatim text remains untouched.`);
      await loadData(updated.id);
    } catch (err) {
      setError(formatApiErrorForUser(err));
    } finally {
      setSaving(false);
    }
  };

  const handlePreviewCleanup = async () => {
    if (!selectedScript) return;
    setRunningCleanup(true);
    setError(null);
    setSuccess(null);
    try {
      const preview = await cleanupScript(selectedScript.id, {
        mode: cleanupMode,
        source: cleanupSource,
        apply_to_edited: false,
      });
      setCleanupPreview(preview);
    } catch (err) {
      setError(formatApiErrorForUser(err));
    } finally {
      setRunningCleanup(false);
    }
  };

  const handleApplyCleanup = async () => {
    if (!selectedScript) return;
    setRunningCleanup(true);
    setError(null);
    setSuccess(null);
    try {
      const applied = await cleanupScript(selectedScript.id, {
        mode: cleanupMode,
        source: cleanupSource,
        apply_to_edited: true,
      });
      setCleanupPreview(null);
      setSuccess(`Applied ${applied.mode} to edited version (${applied.notes}). Original text stayed intact.`);
      await loadData(selectedScript.id);
    } catch (err) {
      setError(formatApiErrorForUser(err));
    } finally {
      setRunningCleanup(false);
    }
  };

  const handleDeleteScript = async () => {
    if (!selectedScript) return;
    if (!window.confirm(`Delete script "${selectedScript.title}"? This cannot be undone.`)) {
      return;
    }
    setError(null);
    setSuccess(null);
    try {
      await deleteScript(selectedScript.id);
      setSuccess(`Deleted script "${selectedScript.title}".`);
      await loadData(null);
    } catch (err) {
      setError(formatApiErrorForUser(err));
    }
  };

  const editedMetrics = analyzeScriptText(editText, previewChunkChars);
  const originalMetrics = analyzeScriptText(selectedScript?.original_text || "", previewChunkChars);
  const projectMap = new Map(projects.map((p) => [p.id, p]));

  return (
    <div className="stack-lg">
      <div className="row-between">
        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              if (!newProjectId && projects[0]) setNewProjectId(projects[0].id);
              setShowCreate(true);
            }}
            disabled={projects.length === 0}
          >
            <Plus size={16} />
            <span>New Script</span>
          </button>

          <select
            className="select"
            style={{ width: 240 }}
            value={filterProjectId}
            onChange={(e) => setFilterProjectId(e.target.value)}
            aria-label="Filter scripts by project"
          >
            <option value="">All Projects ({scripts.length})</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                Project: {p.name}
              </option>
            ))}
          </select>
        </div>

        <button type="button" className="btn btn-sm" onClick={() => void loadData(selectedScriptId)}>
          Refresh Scripts
        </button>
      </div>

      {projects.length === 0 && !loading ? (
        <InfoBanner message="Create a project first in My Projects before creating scripts." />
      ) : null}

      {error ? <ErrorBanner message={error} /> : null}
      {success ? <SuccessBanner message={success} /> : null}
      {loading ? <LoadingState message="Loading scripts and projects..." /> : null}

      {!loading ? (
        <div className="grid-profiles">
          <aside className="panel stack-sm" aria-label="Scripts list">
            <h2 className="panel-title">Scripts ({scripts.length})</h2>
            {scripts.length === 0 ? (
              <EmptyState
                title="No scripts yet"
                description="Create a Telugu, English, or mixed script inside a project."
              />
            ) : (
              scripts.map((scr) => {
                const proj = projectMap.get(scr.project_id);
                const m = analyzeScriptText(scr.edited_text);
                return (
                  <button
                    key={scr.id}
                    type="button"
                    className={`list-card stack-sm ${scr.id === selectedScriptId ? "selected" : ""}`}
                    onClick={() => handleSelectScript(scr)}
                  >
                    <div className="row-between">
                      <strong style={{ fontSize: "0.92rem" }}>{scr.title}</strong>
                      <StatusBadge status={scr.language} label={scr.language.toUpperCase()} />
                    </div>
                    <div className="field-hint">{proj ? proj.name : scr.project_id}</div>
                    <div className="row-between field-hint">
                      <span>
                        {m.words} words · {m.characters} chars
                      </span>
                      <span>{formatDateTime(scr.updated_at)}</span>
                    </div>
                  </button>
                );
              })
            )}
          </aside>

          <div className="stack-lg">
            {!selectedScript ? (
              <EmptyState
                title="Select or create a script"
                description="Choose a script on the left to inspect its immutable original text and edit the synthesis version."
              />
            ) : (
              <>
                <section className="panel stack-md">
                  <div className="row-between">
                    <div className="row-wrap">
                      <FileText size={18} />
                      <h2 className="panel-title">{selectedScript.title}</h2>
                      <span className="mono field-hint">{selectedScript.id}</span>
                    </div>
                    <div className="row-wrap">
                      <Link
                        href={`/generate?projectId=${encodeURIComponent(selectedScript.project_id)}&scriptId=${encodeURIComponent(selectedScript.id)}`}
                        className="btn btn-sm btn-primary"
                      >
                        <AudioWaveform size={14} />
                        <span>Send to Generation Studio</span>
                      </Link>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => void handleDeleteScript()}
                      >
                        <Trash2 size={14} />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>

                  {/* Validation & Live Metrics */}
                  <div className="panel-elevated row-between">
                    <div className="row-wrap" style={{ gap: 14, fontSize: "0.84rem" }}>
                      <span>
                        <strong>Words:</strong> {editedMetrics.words}
                      </span>
                      <span>
                        <strong>Chars:</strong> {editedMetrics.characters}
                      </span>
                      <span>
                        <strong>Lines:</strong> {editedMetrics.lines}
                      </span>
                      <span>
                        <strong>Est. Sections (@{previewChunkChars} chars):</strong>{" "}
                        {editedMetrics.estimatedSegments}
                      </span>
                    </div>
                    <div className="row-wrap">
                      {editedMetrics.hasTeluguScript ? (
                        <span className="badge badge-info">Telugu Unicode</span>
                      ) : null}
                      {editedMetrics.hasLatinScript ? (
                        <span className="badge badge-muted">Latin Script</span>
                      ) : null}
                      {editText.trim().length > 0 ? (
                        <span className="badge badge-success">Valid for Chunking</span>
                      ) : (
                        <span className="badge badge-danger">Empty Text</span>
                      )}
                    </div>
                  </div>

                  {/* Script Form */}
                  <form className="stack-md" onSubmit={(e) => void handleSaveEdited(e)}>
                    <div className="grid-3">
                      <label className="field">
                        <span className="field-label">Script Title</span>
                        <input
                          className="input"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          required
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Script Language Tag</span>
                        <select
                          className="select"
                          value={editLang}
                          onChange={(e) => setEditLang(e.target.value as ScriptLanguage)}
                        >
                          <option value="en">English (en)</option>
                          <option value="te">Telugu (te)</option>
                          <option value="mixed">Mixed EN + Telugu (mixed)</option>
                        </select>
                      </label>
                      <label className="field">
                        <span className="field-label">Chunk Estimate Size (300–2000)</span>
                        <input
                          type="number"
                          min={300}
                          max={2000}
                          className="input"
                          value={previewChunkChars}
                          onChange={(e) => setPreviewChunkChars(Number(e.target.value) || 2000)}
                        />
                      </label>
                    </div>

                    <div className="grid-2">
                      <div className="field">
                        <div className="row-between">
                          <span className="field-label">Original Text (Preserved Verbatim)</span>
                          <span className="field-hint">
                            {originalMetrics.words} words · {originalMetrics.characters} chars
                          </span>
                        </div>
                        <textarea
                          className="textarea telugu-text"
                          style={{ minHeight: 240, opacity: 0.85 }}
                          value={selectedScript.original_text}
                          readOnly
                        />
                      </div>

                      <div className="field">
                        <div className="row-between">
                          <span className="field-label">Edited Script Version</span>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setEditText(selectedScript.original_text)}
                          >
                            Reset to Original
                          </button>
                        </div>
                        <textarea
                          className="textarea telugu-text"
                          style={{ minHeight: 240 }}
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    <div className="row-between">
                      <span className="field-hint">
                        Last rewrite state: <strong className="mono">{selectedScript.rewrite_mode}</strong>
                        {selectedScript.rewrite_notes ? ` — ${selectedScript.rewrite_notes}` : ""}
                      </span>
                      <button type="submit" className="btn btn-primary" disabled={saving || !editText.trim()}>
                        {saving ? "Saving..." : "Save Edited Script"}
                      </button>
                    </div>
                  </form>
                </section>

                {/* Optional Local Cleanup Preview (Requires Explicit Approval) */}
                <section className="panel stack-md">
                  <div className="panel-header" style={{ marginBottom: 0 }}>
                    <div>
                      <h3 className="panel-title">Optional Local Cleanup Preview (Zero Silent Rewrites)</h3>
                      <p className="panel-desc">
                        Preview whitespace/punctuation cleanup locally without overwriting your text. Apply only if
                        you explicitly approve the preview.
                      </p>
                    </div>
                  </div>

                  <div className="row-wrap">
                    <select
                      className="select"
                      style={{ width: 220 }}
                      value={cleanupMode}
                      onChange={(e) => setCleanupMode(e.target.value as CleanupMode)}
                    >
                      <option value="cleanup">Whitespace & Newline Cleanup</option>
                      <option value="natural_punctuation">Natural Punctuation Pauses</option>
                    </select>
                    <select
                      className="select"
                      style={{ width: 190 }}
                      value={cleanupSource}
                      onChange={(e) => setCleanupSource(e.target.value as TextSource)}
                    >
                      <option value="edited">From Edited Version</option>
                      <option value="original">From Original Version</option>
                    </select>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => void handlePreviewCleanup()}
                      disabled={runningCleanup}
                    >
                      <Sparkles size={15} />
                      <span>{runningCleanup ? "Generating Preview..." : "Preview Cleanup"}</span>
                    </button>
                  </div>

                  {cleanupPreview ? (
                    <div className="panel-elevated stack-md">
                      <div className="row-between">
                        <strong>Cleanup Preview ({cleanupPreview.mode})</strong>
                        <span className="badge badge-info">Preview Only — Not Applied Yet</span>
                      </div>
                      <div className="field-hint">Notes: {cleanupPreview.notes}</div>
                      <textarea
                        className="textarea telugu-text"
                        style={{ minHeight: 150 }}
                        value={cleanupPreview.preview_text}
                        readOnly
                      />
                      <div className="row-wrap">
                        <button
                          type="button"
                          className="btn btn-emerald"
                          onClick={() => void handleApplyCleanup()}
                          disabled={runningCleanup}
                        >
                          <Check size={15} />
                          <span>Approve & Apply to Edited Version</span>
                        </button>
                        <button type="button" className="btn" onClick={() => setCleanupPreview(null)}>
                          Discard Preview
                        </button>
                      </div>
                    </div>
                  ) : null}
                </section>
              </>
            )}
          </div>
        </div>
      ) : null}

      {showCreate ? (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Create script">
          <div className="modal-card stack-md">
            <div className="row-between">
              <h2 className="panel-title">Create New Script</h2>
              <button type="button" className="btn btn-sm" onClick={() => setShowCreate(false)}>
                Close
              </button>
            </div>
            <form className="stack-md" onSubmit={(e) => void handleCreateScript(e)}>
              <label className="field">
                <span className="field-label">Project</span>
                <select
                  className="select"
                  value={newProjectId}
                  onChange={(e) => setNewProjectId(e.target.value)}
                  required
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({languageLabel(p.default_language)})
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid-2">
                <label className="field">
                  <span className="field-label">Script Title</span>
                  <input
                    className="input"
                    placeholder="e.g., Chapter 1 Telugu Narration"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    required
                  />
                </label>
                <label className="field">
                  <span className="field-label">Script Language</span>
                  <select
                    className="select"
                    value={newLang}
                    onChange={(e) => setNewLang(e.target.value as ScriptLanguage)}
                  >
                    <option value="en">English (en)</option>
                    <option value="te">Telugu (te)</option>
                    <option value="mixed">Mixed EN + Telugu (mixed)</option>
                  </select>
                </label>
              </div>

              <label className="field">
                <span className="field-label">Original Script Text (Stored Verbatim — Telugu Unicode Supported)</span>
                <textarea
                  className="textarea telugu-text"
                  style={{ minHeight: 180 }}
                  placeholder="Paste or type your narration script here (తెలుగు లేదా English)..."
                  value={newOriginalText}
                  onChange={(e) => setNewOriginalText(e.target.value)}
                  required
                />
              </label>

              <div className="row-between">
                <span className="field-hint">
                  {analyzeScriptText(newOriginalText).words} words ·{" "}
                  {analyzeScriptText(newOriginalText).characters} chars
                </span>
                <div className="row-wrap">
                  <button type="button" className="btn" onClick={() => setShowCreate(false)}>
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={creating || !newOriginalText.trim()}
                  >
                    {creating ? "Creating..." : "Create Script"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function ScriptsPage() {
  return (
    <Suspense fallback={<LoadingState message="Loading Script Studio..." />}>
      <ScriptsContent />
    </Suspense>
  );
}
