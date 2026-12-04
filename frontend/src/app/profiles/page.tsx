"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Archive,
  AudioWaveform,
  CheckCircle2,
  FileAudio,
  Mic2,
  Plus,
  ShieldCheck,
  Upload,
} from "lucide-react";
import {
  activateProfileRecording,
  archiveProfile,
  createProfile,
  formatApiErrorForUser,
  listProfiles,
  updateProfile,
  updateProfileTranscript,
  uploadProfileRecording,
  validateProfile,
} from "@/lib/api";
import { formatDateTime, formatExactSeconds, languageLabel, shortHash } from "@/lib/format";
import { EmptyState, ErrorBanner, InfoBanner, LoadingState, SuccessBanner } from "@/components/StateBoxes";
import { StatusBadge } from "@/components/StatusBadge";
import type { ProfileValidationResponse, TtsLanguage, VoiceProfileOut } from "@/types/api";

function ProfilesContent() {
  const searchParams = useSearchParams();
  const [profiles, setProfiles] = useState<VoiceProfileOut[]>([]);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [validation, setValidation] = useState<ProfileValidationResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Create Profile Modal State
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newOwnerLabel, setNewOwnerLabel] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newLangs, setNewLangs] = useState<TtsLanguage[]>(["en", "te"]);
  const [newConsent, setNewConsent] = useState(false);
  const [creating, setCreating] = useState(false);

  // Edit Profile State
  const [editName, setEditName] = useState("");
  const [editOwnerLabel, setEditOwnerLabel] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editLangs, setEditLangs] = useState<TtsLanguage[]>(["en", "te"]);
  const [savingEdit, setSavingEdit] = useState(false);

  // Upload Reference Recording State
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadLang, setUploadLang] = useState<TtsLanguage>("en");
  const [uploadTranscript, setUploadTranscript] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);

  // Transcript Editing per recording_id
  const [editingRecId, setEditingRecId] = useState<string | null>(null);
  const [editingTranscriptText, setEditingTranscriptText] = useState("");
  const [savingTranscript, setSavingTranscript] = useState(false);

  useEffect(() => {
    if (searchParams.get("action") === "create") {
      setShowCreate(true);
    }
  }, [searchParams]);

  const selectedProfile = profiles.find((p) => p.id === selectedId) || null;

  const syncFormWithProfile = (profile: VoiceProfileOut | null) => {
    if (!profile) return;
    setEditName(profile.display_name);
    setEditOwnerLabel(profile.owner_label);
    setEditDescription(profile.description);
    const langs: TtsLanguage[] = (profile.supported_languages as string[]).filter(
      (l): l is TtsLanguage => l === "en" || l === "te",
    );
    setEditLangs(langs.length > 0 ? langs : ["en"]);
    const activeRec = profile.recordings.find((r) => r.id === profile.active_recording_id);
    if (activeRec) {
      setUploadLang(activeRec.language);
    }
  };

  const runValidation = useCallback(async (profileId: string) => {
    try {
      const res = await validateProfile(profileId);
      setValidation(res);
    } catch (err) {
      setValidation(null);
      setError(formatApiErrorForUser(err));
    }
  }, []);

  const loadProfiles = useCallback(
    async (preferSelectId?: string | null) => {
      setLoading(true);
      setError(null);
      try {
        const list = await listProfiles(includeArchived);
        setProfiles(list);
        const targetId =
          (preferSelectId && list.find((p) => p.id === preferSelectId)?.id) ||
          (selectedId && list.find((p) => p.id === selectedId)?.id) ||
          list[0]?.id ||
          null;
        setSelectedId(targetId);
        const chosen = list.find((p) => p.id === targetId) || null;
        syncFormWithProfile(chosen);
        if (chosen) {
          void runValidation(chosen.id);
        } else {
          setValidation(null);
        }
      } catch (err) {
        setError(formatApiErrorForUser(err));
      } finally {
        setLoading(false);
      }
    },
    [includeArchived, selectedId, runValidation],
  );

  useEffect(() => {
    void loadProfiles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [includeArchived]);

  const handleSelectProfile = (prof: VoiceProfileOut) => {
    setSelectedId(prof.id);
    setEditingRecId(null);
    setSuccess(null);
    setError(null);
    syncFormWithProfile(prof);
    void runValidation(prof.id);
  };

  const toggleLang = (list: TtsLanguage[], code: TtsLanguage): TtsLanguage[] => {
    if (list.includes(code)) {
      return list.length > 1 ? list.filter((x) => x !== code) : list;
    }
    return [...list, code];
  };

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!newConsent) {
      setError("Explicit voice-owner consent must be confirmed before creating any voice profile.");
      return;
    }
    setCreating(true);
    try {
      const created = await createProfile({
        display_name: newName,
        owner_label: newOwnerLabel,
        description: newDescription,
        consent_confirmed: newConsent,
        supported_languages: newLangs,
      });
      setShowCreate(false);
      setNewName("");
      setNewOwnerLabel("");
      setNewDescription("");
      setNewConsent(false);
      setSuccess(`Created voice profile "${created.display_name}" (${created.id}). Now upload a reference recording.`);
      await loadProfiles(created.id);
    } catch (err) {
      setError(formatApiErrorForUser(err));
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProfile) return;
    setSavingEdit(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await updateProfile(selectedProfile.id, {
        display_name: editName,
        owner_label: editOwnerLabel,
        description: editDescription,
        supported_languages: editLangs,
      });
      setSuccess(`Saved profile metadata for "${updated.display_name}".`);
      await loadProfiles(updated.id);
    } catch (err) {
      setError(formatApiErrorForUser(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleUploadRecording = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProfile) return;
    setError(null);
    setSuccess(null);
    if (!uploadFile) {
      setError("Choose an audio/video file (.wav, .mp3, .mp4, .m4a, .flac, .ogg) to upload.");
      return;
    }
    if (!uploadTranscript.trim()) {
      setError("Exact spoken reference transcript is required for SPRING_F5 voice cloning.");
      return;
    }
    setUploading(true);
    setUploadPercent(0);
    try {
      const updated = await uploadProfileRecording(selectedProfile.id, {
        file: uploadFile,
        language: uploadLang,
        referenceTranscript: uploadTranscript.trim(),
        onProgress: (pct) => setUploadPercent(pct),
      });
      setUploadFile(null);
      setUploadTranscript("");
      setSuccess(
        `Uploaded and prepared 24 kHz mono reference recording for "${updated.display_name}". Previous recordings remain preserved in history.`,
      );
      await loadProfiles(updated.id);
    } catch (err) {
      setError(formatApiErrorForUser(err));
    } finally {
      setUploading(false);
    }
  };

  const handleSaveTranscript = async (recordingId: string) => {
    if (!selectedProfile) return;
    setSavingTranscript(true);
    setError(null);
    setSuccess(null);
    try {
      await updateProfileTranscript(selectedProfile.id, {
        recording_id: recordingId,
        reference_transcript: editingTranscriptText,
      });
      setEditingRecId(null);
      setSuccess(`Updated reference transcript for recording ${recordingId}.`);
      await loadProfiles(selectedProfile.id);
    } catch (err) {
      setError(formatApiErrorForUser(err));
    } finally {
      setSavingTranscript(false);
    }
  };

  const handleActivateRecording = async (recordingId: string) => {
    if (!selectedProfile) return;
    setError(null);
    setSuccess(null);
    try {
      await activateProfileRecording(selectedProfile.id, recordingId);
      setSuccess(`Set recording ${recordingId} active on "${selectedProfile.display_name}".`);
      await loadProfiles(selectedProfile.id);
    } catch (err) {
      setError(formatApiErrorForUser(err));
    }
  };

  const handleArchiveProfile = async () => {
    if (!selectedProfile) return;
    if (!window.confirm(`Archive voice profile "${selectedProfile.display_name}"? Historical jobs remain linked.`)) {
      return;
    }
    setError(null);
    setSuccess(null);
    try {
      await archiveProfile(selectedProfile.id);
      setSuccess(`Archived profile "${selectedProfile.display_name}".`);
      await loadProfiles(null);
    } catch (err) {
      setError(formatApiErrorForUser(err));
    }
  };

  return (
    <div className="stack-lg">
      <div className="row-between">
        <div className="row-wrap">
          <button type="button" className="btn btn-primary" onClick={() => setShowCreate(true)}>
            <Plus size={16} />
            <span>New Voice Profile</span>
          </button>
          <label className="row-wrap" style={{ fontSize: "0.86rem", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
            />
            <span>Show archived profiles</span>
          </label>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => void loadProfiles(selectedId)}>
          Refresh Profiles
        </button>
      </div>

      {error ? <ErrorBanner message={error} /> : null}
      {success ? <SuccessBanner message={success} /> : null}

      {loading ? <LoadingState message="Loading voice profiles..." /> : null}

      {!loading ? (
        <div className="grid-profiles">
          <aside className="panel stack-sm" aria-label="Voice profiles roster">
            <div className="row-between">
              <h2 className="panel-title">Voice Profiles ({profiles.length})</h2>
            </div>
            {profiles.length === 0 ? (
              <EmptyState
                title="No voice profiles yet"
                description="Create independent profiles such as My Voice or Brother's Voice with consent confirmation."
              />
            ) : (
              profiles.map((prof) => {
                const isSelected = prof.id === selectedId;
                return (
                  <button
                    key={prof.id}
                    type="button"
                    className={`list-card stack-sm ${isSelected ? "selected" : ""}`}
                    onClick={() => handleSelectProfile(prof)}
                  >
                    <div className="row-between">
                      <strong style={{ fontSize: "0.94rem" }}>{prof.display_name}</strong>
                      <StatusBadge status={prof.status} />
                    </div>
                    <div className="field-hint">Owner: {prof.owner_label}</div>
                    <div className="row-between field-hint">
                      <span>{prof.recordings.length} recording(s)</span>
                      <span>{prof.supported_languages.join(" / ").toUpperCase()}</span>
                    </div>
                  </button>
                );
              })
            )}
          </aside>

          <div className="stack-lg">
            {!selectedProfile ? (
              <EmptyState
                title="Select or create a voice profile"
                description="Choose a profile on the left to inspect its reference recordings, consent status, and readiness."
              />
            ) : (
              <>
                <section className="active-voice-banner stack-sm">
                  <div className="row-between">
                    <div className="row-wrap">
                      <Mic2 size={18} />
                      <strong style={{ fontSize: "1.06rem" }}>{selectedProfile.display_name}</strong>
                      <StatusBadge status={selectedProfile.status} />
                    </div>
                    <div className="row-wrap">
                      {selectedProfile.status !== "archived" ? (
                        <Link
                          href={`/generate?profileId=${encodeURIComponent(selectedProfile.id)}`}
                          className="btn btn-sm btn-primary"
                        >
                          <AudioWaveform size={14} />
                          <span>Use in Generation Studio</span>
                        </Link>
                      ) : null}
                      {selectedProfile.status !== "archived" ? (
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => void handleArchiveProfile()}>
                          <Archive size={14} />
                          <span>Archive</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <div className="field-hint row-wrap" style={{ gap: 14 }}>
                    <span className="mono">ID: {selectedProfile.id}</span>
                    <span>Owner: {selectedProfile.owner_label}</span>
                    <span>
                      Consent:{" "}
                      {selectedProfile.consent_confirmed
                        ? `Confirmed (${formatDateTime(selectedProfile.consent_confirmed_at)})`
                        : "Unconfirmed"}
                    </span>
                  </div>
                </section>

                {/* Readiness Validation Card */}
                <section className="panel stack-sm">
                  <div className="row-between">
                    <div className="row-wrap">
                      <ShieldCheck size={17} />
                      <h3 className="panel-title">Profile Readiness Check</h3>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void runValidation(selectedProfile.id)}
                    >
                      Validate Readiness
                    </button>
                  </div>
                  {validation ? (
                    validation.ready_for_generation ? (
                      <SuccessBanner
                        message={`Ready for speech generation. Active reference recording: ${validation.active_recording_id}`}
                      />
                    ) : (
                      <div className="alert alert-warn stack-sm" role="status">
                        <div>
                          <strong>Not Ready for Generation:</strong>
                        </div>
                        <ul style={{ margin: 0, paddingLeft: 18 }}>
                          {validation.reasons.map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>
                      </div>
                    )
                  ) : null}
                </section>

                {/* Profile Metadata Editor */}
                <section className="panel">
                  <div className="panel-header">
                    <div>
                      <h3 className="panel-title">Profile Details</h3>
                      <p className="panel-desc">Edit display name, speaker label, description, and supported languages.</p>
                    </div>
                  </div>
                  <form className="stack-md" onSubmit={(e) => void handleUpdateProfile(e)}>
                    <div className="grid-2">
                      <label className="field">
                        <span className="field-label">Display Name</span>
                        <input
                          className="input"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          required
                          disabled={selectedProfile.status === "archived"}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Speaker Identity / Relationship Label</span>
                        <input
                          className="input"
                          value={editOwnerLabel}
                          onChange={(e) => setEditOwnerLabel(e.target.value)}
                          required
                          disabled={selectedProfile.status === "archived"}
                        />
                      </label>
                    </div>
                    <label className="field">
                      <span className="field-label">Description & Recording Notes</span>
                      <textarea
                        className="textarea"
                        style={{ minHeight: 74 }}
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                        disabled={selectedProfile.status === "archived"}
                      />
                    </label>
                    <div className="row-between">
                      <div className="row-wrap" style={{ gap: 14 }}>
                        <span className="field-label">Supported Languages:</span>
                        {(["en", "te"] as TtsLanguage[]).map((lang) => (
                          <label key={lang} className="row-wrap" style={{ gap: 6, fontSize: "0.86rem" }}>
                            <input
                              type="checkbox"
                              checked={editLangs.includes(lang)}
                              onChange={() => setEditLangs((prev) => toggleLang(prev, lang))}
                              disabled={selectedProfile.status === "archived"}
                            />
                            <span>{languageLabel(lang)}</span>
                          </label>
                        ))}
                      </div>
                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={savingEdit || selectedProfile.status === "archived"}
                      >
                        {savingEdit ? "Saving..." : "Save Profile Changes"}
                      </button>
                    </div>
                  </form>
                </section>

                {/* Upload Reference Recording */}
                <section className="panel stack-md">
                  <div className="panel-header" style={{ marginBottom: 0 }}>
                    <div>
                      <h3 className="panel-title">Upload Reference Recording</h3>
                      <p className="panel-desc">
                        Uploading a new recording sets it active while preserving all previous uploads intact in history.
                      </p>
                    </div>
                  </div>

                  <InfoBanner message="Recording Requirements: Clear single-speaker voice, minimal noise/echo, 8–15s recommended (backend accepts 2.0s–120.0s, max 100 MB, .wav/.mp3/.mp4/.m4a/.flac/.ogg). Converted non-destructively to 24 kHz mono PCM16 WAV. Exact spoken words required." />

                  <form className="stack-md" onSubmit={(e) => void handleUploadRecording(e)}>
                    <div className="grid-2">
                      <label className="field">
                        <span className="field-label">Audio / Video File</span>
                        <input
                          type="file"
                          className="input"
                          accept=".wav,.mp3,.mp4,.m4a,.flac,.ogg"
                          onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                          disabled={uploading || selectedProfile.status === "archived"}
                        />
                        {uploadFile ? (
                          <span className="field-hint">
                            Selected: {uploadFile.name} ({(uploadFile.size / (1024 * 1024)).toFixed(2)} MB)
                          </span>
                        ) : null}
                      </label>

                      <label className="field">
                        <span className="field-label">Reference Recording Language</span>
                        <select
                          className="select"
                          value={uploadLang}
                          onChange={(e) => setUploadLang(e.target.value as TtsLanguage)}
                          disabled={uploading || selectedProfile.status === "archived"}
                        >
                          <option value="en">English (en)</option>
                          <option value="te">Telugu (te)</option>
                        </select>
                      </label>
                    </div>

                    <label className="field">
                      <span className="field-label">Exact Spoken Reference Transcript (Telugu Unicode & English supported)</span>
                      <textarea
                        className="textarea telugu-text"
                        placeholder="Enter the exact words spoken in this recording (do not paraphrase or translate)..."
                        value={uploadTranscript}
                        onChange={(e) => setUploadTranscript(e.target.value)}
                        required
                        disabled={uploading || selectedProfile.status === "archived"}
                      />
                    </label>

                    {uploading ? (
                      <div className="stack-sm">
                        <div className="row-between field-hint">
                          <span>Uploading and converting to 24 kHz mono WAV...</span>
                          <span className="mono">{uploadPercent}%</span>
                        </div>
                        <div className="progress-track">
                          <div className="progress-fill" style={{ width: `${uploadPercent}%` }} />
                        </div>
                      </div>
                    ) : null}

                    <div className="row-between">
                      <span className="field-hint">Original upload SHA256 is stored permanently alongside the recording.</span>
                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={uploading || selectedProfile.status === "archived"}
                      >
                        <Upload size={15} />
                        <span>{uploading ? `Uploading (${uploadPercent}%)...` : "Upload & Set Active Recording"}</span>
                      </button>
                    </div>
                  </form>
                </section>

                {/* Recording History */}
                <section className="panel stack-md">
                  <div className="row-between">
                    <div>
                      <h3 className="panel-title">Recording History ({selectedProfile.recordings.length})</h3>
                      <p className="panel-desc">
                        Every uploaded reference file is preserved with SHA256 hashes and audio diagnostics. Uploading a
                        new file switches the active recording without deleting prior history.
                      </p>
                    </div>
                  </div>

                  {selectedProfile.recordings.length === 0 ? (
                    <EmptyState
                      title="No recordings uploaded for this profile"
                      description="Upload a clean voice sample above to activate this profile for generation."
                    />
                  ) : (
                    <div className="stack-sm">
                      {selectedProfile.recordings.map((rec) => {
                        const isEditingThis = editingRecId === rec.id;
                        return (
                          <div
                            key={rec.id}
                            className="panel-elevated stack-sm"
                            style={{
                              borderColor: rec.is_active ? "var(--accent)" : undefined,
                            }}
                          >
                            <div className="row-between">
                              <div className="row-wrap">
                                <FileAudio size={16} />
                                <strong>{rec.original_filename}</strong>
                                {rec.is_active ? (
                                  <span className="badge badge-success">
                                    <CheckCircle2 size={12} /> Active Recording
                                  </span>
                                ) : (
                                  <>
                                    <span className="badge badge-muted">Archived in History</span>
                                    {selectedProfile.status !== "archived" ? (
                                      <button
                                        type="button"
                                        className="btn btn-sm btn-primary"
                                        onClick={() => void handleActivateRecording(rec.id)}
                                      >
                                        Set Active
                                      </button>
                                    ) : null}
                                  </>
                                )}
                                <StatusBadge status={rec.validation_status} />
                              </div>
                              <span className="mono field-hint">{rec.id}</span>
                            </div>

                            <div className="field-hint row-wrap" style={{ gap: 12 }}>
                              <span>Lang: {languageLabel(rec.language)}</span>
                              <span>Duration: {formatExactSeconds(rec.duration_seconds)}</span>
                              <span>Sample Rate: {rec.sample_rate || "—"} Hz</span>
                              <span>Channels: {rec.channels || "—"}</span>
                              <span>RMS: {rec.rms_dbfs !== null ? `${rec.rms_dbfs} dBFS` : "—"}</span>
                              <span>Clipped: {rec.clipped_samples}</span>
                              <span className="mono">Orig SHA: {shortHash(rec.original_sha256, 12)}</span>
                            </div>

                            {rec.validation_notes ? (
                              <div className="field-hint">Notes: {rec.validation_notes}</div>
                            ) : null}

                            {!isEditingThis ? (
                              <div className="panel stack-sm" style={{ padding: 12 }}>
                                <div className="row-between">
                                  <span className="field-label">Reference Transcript</span>
                                  {selectedProfile.status !== "archived" ? (
                                    <button
                                      type="button"
                                      className="btn btn-sm"
                                      onClick={() => {
                                        setEditingRecId(rec.id);
                                        setEditingTranscriptText(rec.reference_transcript);
                                      }}
                                    >
                                      Edit Transcript
                                    </button>
                                  ) : null}
                                </div>
                                <div className="telugu-text" style={{ fontSize: "0.92rem" }}>
                                  {rec.reference_transcript}
                                </div>
                              </div>
                            ) : (
                              <div className="stack-sm">
                                <textarea
                                  className="textarea telugu-text"
                                  value={editingTranscriptText}
                                  onChange={(e) => setEditingTranscriptText(e.target.value)}
                                />
                                <div className="row-wrap">
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-primary"
                                    disabled={savingTranscript || !editingTranscriptText.trim()}
                                    onClick={() => void handleSaveTranscript(rec.id)}
                                  >
                                    {savingTranscript ? "Saving..." : "Save Transcript"}
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    onClick={() => setEditingRecId(null)}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
        </div>
      ) : null}

      {showCreate ? (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Create voice profile">
          <div className="modal-card stack-md">
            <div className="row-between">
              <h2 className="panel-title">Create New Voice Profile</h2>
              <button type="button" className="btn btn-sm" onClick={() => setShowCreate(false)}>
                Close
              </button>
            </div>

            <form className="stack-md" onSubmit={(e) => void handleCreateProfile(e)}>
              <label className="field">
                <span className="field-label">Voice Profile Name</span>
                <input
                  className="input"
                  placeholder="e.g., My Voice, Brother's Voice"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  required
                />
              </label>

              <label className="field">
                <span className="field-label">Voice Owner Identity / Relationship Label</span>
                <input
                  className="input"
                  placeholder="e.g., Self (Krupakar), Brother (Ramesh)"
                  value={newOwnerLabel}
                  onChange={(e) => setNewOwnerLabel(e.target.value)}
                  required
                />
              </label>

              <label className="field">
                <span className="field-label">Description (optional)</span>
                <textarea
                  className="textarea"
                  style={{ minHeight: 72 }}
                  placeholder="Conversational narration tone, recording mic details, etc."
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                />
              </label>

              <div className="field">
                <span className="field-label">Supported Languages</span>
                <div className="row-wrap" style={{ gap: 14 }}>
                  {(["en", "te"] as TtsLanguage[]).map((lang) => (
                    <label key={lang} className="row-wrap" style={{ gap: 6, fontSize: "0.88rem" }}>
                      <input
                        type="checkbox"
                        checked={newLangs.includes(lang)}
                        onChange={() => setNewLangs((prev) => toggleLang(prev, lang))}
                      />
                      <span>{languageLabel(lang)}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="alert alert-warn stack-sm">
                <div style={{ fontWeight: 700 }}>Voice-Owner Consent Verification Required</div>
                <label className="row-wrap" style={{ alignItems: "flex-start", gap: 10, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={newConsent}
                    onChange={(e) => setNewConsent(e.target.checked)}
                    style={{ marginTop: 4 }}
                  />
                  <span style={{ fontSize: "0.84rem" }}>
                    I confirm this voice belongs to me or that the named speaker has explicitly consented to local voice
                    cloning for this profile. Consent timestamp is recorded by the backend.
                  </span>
                </label>
              </div>

              <div className="row-between">
                <button type="button" className="btn" onClick={() => setShowCreate(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={creating || !newConsent}>
                  {creating ? "Creating..." : "Create Voice Profile"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function ProfilesPage() {
  return (
    <Suspense fallback={<LoadingState message="Loading voice profiles..." />}>
      <ProfilesContent />
    </Suspense>
  );
}
