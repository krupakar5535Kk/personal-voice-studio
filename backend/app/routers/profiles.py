"""Multi-voice profile management, consent verification, and reference upload endpoints."""

from __future__ import annotations

import json
import shutil
from dataclasses import asdict
from pathlib import Path

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile

from backend.app.config import FROZEN_ENGINE_CONFIG
from backend.app.db.connection import utc_now_iso
from backend.app.schemas import (
    ProfileValidationResponse,
    TranscriptUpdateRequest,
    VoiceProfileCreate,
    VoiceProfileOut,
    VoiceProfileUpdate,
    VoiceRecordingOut,
)
from backend.app.services.audio_utils import validate_and_prepare_reference
from backend.app.services.storage import (
    SecurityPathError,
    new_id,
    resolve_within_base,
    sanitize_filename,
    sha256_file,
    validate_audio_extension,
    validate_safe_id,
)


router = APIRouter(prefix="/api/v1/profiles", tags=["Voice Profiles"])


def _row_to_recording(row) -> VoiceRecordingOut:
    return VoiceRecordingOut(
        id=row["id"],
        profile_id=row["profile_id"],
        original_filename=row["original_filename"],
        original_sha256=row["original_sha256"],
        processed_sha256=row["processed_sha256"],
        reference_transcript=row["reference_transcript"],
        language=row["language"],
        sample_rate=row["sample_rate"],
        channels=row["channels"],
        duration_seconds=row["duration_seconds"],
        format=row["format"],
        clipped_samples=int(row["clipped_samples"] or 0),
        rms_dbfs=row["rms_dbfs"],
        validation_status=row["validation_status"],
        validation_notes=row["validation_notes"],
        is_active=bool(row["is_active"]),
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


def _load_profile(conn, profile_id: str) -> VoiceProfileOut:
    validate_safe_id(profile_id, "profile_id")
    row = conn.execute("SELECT * FROM voice_profiles WHERE id = ?;", (profile_id,)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail=f"Voice profile '{profile_id}' not found.")
    recs = conn.execute(
        "SELECT * FROM voice_profile_recordings WHERE profile_id = ? ORDER BY created_at DESC;",
        (profile_id,),
    ).fetchall()
    return VoiceProfileOut(
        id=row["id"],
        display_name=row["display_name"],
        description=row["description"],
        owner_label=row["owner_label"],
        consent_confirmed=bool(row["consent_confirmed"]),
        consent_confirmed_at=row["consent_confirmed_at"],
        active_recording_id=row["active_recording_id"],
        supported_languages=json.loads(row["supported_languages"]),
        inference_config=json.loads(row["inference_config"]),
        status=row["status"],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
        recordings=[_row_to_recording(r) for r in recs],
    )


@router.post("", response_model=VoiceProfileOut, status_code=201)
def create_profile(payload: VoiceProfileCreate, request: Request) -> VoiceProfileOut:
    if not payload.consent_confirmed:
        raise HTTPException(
            status_code=422,
            detail="Explicit voice-owner consent confirmation is required to create a voice profile.",
        )

    db = request.app.state.db
    profile_id = new_id("vp")
    now = utc_now_iso()
    frozen_cfg = json.dumps(asdict(FROZEN_ENGINE_CONFIG))

    with db.session(write=True) as conn:
        conn.execute(
            """
            INSERT INTO voice_profiles (
                id, display_name, description, owner_label, consent_confirmed,
                consent_confirmed_at, active_recording_id, supported_languages,
                inference_config, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?);
            """,
            (
                profile_id,
                payload.display_name.strip(),
                payload.description.strip(),
                payload.owner_label.strip(),
                1,
                now,
                json.dumps(payload.supported_languages),
                frozen_cfg,
                "pending",
                now,
                now,
            ),
        )
        return _load_profile(conn, profile_id)


@router.get("", response_model=list[VoiceProfileOut])
def list_profiles(request: Request, include_archived: bool = False) -> list[VoiceProfileOut]:
    db = request.app.state.db
    with db.session(write=False) as conn:
        query = "SELECT id FROM voice_profiles"
        if not include_archived:
            query += " WHERE status != 'archived'"
        query += " ORDER BY created_at DESC;"
        rows = conn.execute(query).fetchall()
        return [_load_profile(conn, r["id"]) for r in rows]


@router.get("/{profile_id}", response_model=VoiceProfileOut)
def get_profile(profile_id: str, request: Request) -> VoiceProfileOut:
    db = request.app.state.db
    try:
        validate_safe_id(profile_id, "profile_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    with db.session(write=False) as conn:
        return _load_profile(conn, profile_id)


@router.patch("/{profile_id}", response_model=VoiceProfileOut)
def update_profile(profile_id: str, payload: VoiceProfileUpdate, request: Request) -> VoiceProfileOut:
    db = request.app.state.db
    try:
        validate_safe_id(profile_id, "profile_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    with db.session(write=True) as conn:
        existing = conn.execute("SELECT * FROM voice_profiles WHERE id = ?;", (profile_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail=f"Voice profile '{profile_id}' not found.")

        display_name = payload.display_name.strip() if payload.display_name is not None else existing["display_name"]
        description = payload.description.strip() if payload.description is not None else existing["description"]
        owner_label = payload.owner_label.strip() if payload.owner_label is not None else existing["owner_label"]
        langs = (
            json.dumps(payload.supported_languages)
            if payload.supported_languages is not None
            else existing["supported_languages"]
        )
        consent = existing["consent_confirmed"]
        consent_at = existing["consent_confirmed_at"]
        if payload.consent_confirmed is not None:
            consent = 1 if payload.consent_confirmed else 0
            consent_at = utc_now_iso() if payload.consent_confirmed else None

        conn.execute(
            """
            UPDATE voice_profiles
            SET display_name = ?, description = ?, owner_label = ?,
                consent_confirmed = ?, consent_confirmed_at = ?,
                supported_languages = ?, updated_at = ?
            WHERE id = ?;
            """,
            (display_name, description, owner_label, consent, consent_at, langs, utc_now_iso(), profile_id),
        )
        return _load_profile(conn, profile_id)


@router.post("/{profile_id}/archive", response_model=VoiceProfileOut)
def archive_profile(profile_id: str, request: Request) -> VoiceProfileOut:
    db = request.app.state.db
    try:
        validate_safe_id(profile_id, "profile_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    with db.session(write=True) as conn:
        existing = conn.execute("SELECT id FROM voice_profiles WHERE id = ?;", (profile_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail=f"Voice profile '{profile_id}' not found.")
        conn.execute(
            "UPDATE voice_profiles SET status = 'archived', updated_at = ? WHERE id = ?;",
            (utc_now_iso(), profile_id),
        )
        return _load_profile(conn, profile_id)


@router.post("/{profile_id}/recordings", response_model=VoiceProfileOut, status_code=201)
def upload_reference_audio(
    profile_id: str,
    request: Request,
    file: UploadFile = File(...),
    language: str = Form("en"),
    reference_transcript: str = Form(...),
) -> VoiceProfileOut:
    if language not in ("en", "te"):
        raise HTTPException(status_code=422, detail="language must be 'en' or 'te'.")
    if not reference_transcript or not reference_transcript.strip():
        raise HTTPException(status_code=422, detail="Exact reference_transcript is required.")

    try:
        validate_safe_id(profile_id, "profile_id")
        ext = validate_audio_extension(file.filename or "")
    except (SecurityPathError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    db = request.app.state.db
    settings = request.app.state.settings

    with db.session(write=False) as conn:
        profile = conn.execute("SELECT * FROM voice_profiles WHERE id = ?;", (profile_id,)).fetchone()
        if not profile:
            raise HTTPException(status_code=404, detail=f"Voice profile '{profile_id}' not found.")
        if profile["status"] == "archived":
            raise HTTPException(status_code=409, detail="Cannot upload recordings to an archived profile.")
        if not profile["consent_confirmed"]:
            raise HTTPException(status_code=422, detail="Voice profile lacks confirmed owner consent.")

    rec_id = new_id("rec")
    safe_name = sanitize_filename(file.filename or f"reference{ext}")
    profile_root = resolve_within_base(settings.voice_profiles_dir, profile_id)
    originals_dir = profile_root / "originals"
    processed_dir = profile_root / "processed"
    originals_dir.mkdir(parents=True, exist_ok=True)
    processed_dir.mkdir(parents=True, exist_ok=True)

    original_path = resolve_within_base(originals_dir, f"{rec_id}_{safe_name}")
    processed_wav_path = resolve_within_base(processed_dir, f"{rec_id}_24k_mono.wav")

    # Stream upload with strict size limit
    written = 0
    try:
        with original_path.open("wb") as out:
            while chunk := file.file.read(1024 * 1024):
                written += len(chunk)
                if written > settings.max_upload_bytes:
                    raise HTTPException(
                        status_code=413,
                        detail=f"Upload exceeds maximum allowed size of {settings.max_upload_bytes // (1024 * 1024)} MB.",
                    )
                out.write(chunk)
        if written == 0:
            raise HTTPException(status_code=422, detail="Uploaded audio file is empty.")

        orig_sha = sha256_file(original_path)
        metrics = validate_and_prepare_reference(
            original_path=original_path,
            processed_wav_path=processed_wav_path,
            min_duration_s=settings.min_ref_duration_s,
            max_duration_s=settings.max_ref_duration_s,
        )
        proc_sha = sha256_file(processed_wav_path)
    except HTTPException:
        if original_path.exists():
            original_path.unlink()
        if processed_wav_path.exists():
            processed_wav_path.unlink()
        raise
    except ValueError as exc:
        if original_path.exists():
            original_path.unlink()
        if processed_wav_path.exists():
            processed_wav_path.unlink()
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        if original_path.exists():
            original_path.unlink()
        if processed_wav_path.exists():
            processed_wav_path.unlink()
        raise HTTPException(status_code=500, detail=f"Audio preparation failed: {exc}") from exc

    now = utc_now_iso()
    with db.session(write=True) as conn:
        # Preserve all previous originals cleanly; mark only the new recording as active
        conn.execute(
            "UPDATE voice_profile_recordings SET is_active = 0, updated_at = ? WHERE profile_id = ?;",
            (now, profile_id),
        )
        conn.execute(
            """
            INSERT INTO voice_profile_recordings (
                id, profile_id, original_filename, original_path, original_sha256,
                processed_wav_path, processed_sha256, reference_transcript, language,
                sample_rate, channels, duration_seconds, format, clipped_samples,
                rms_dbfs, validation_status, validation_notes, is_active, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?);
            """,
            (
                rec_id,
                profile_id,
                safe_name,
                str(original_path),
                orig_sha,
                str(processed_wav_path),
                proc_sha,
                reference_transcript.strip(),
                language,
                metrics.sample_rate,
                metrics.channels,
                metrics.duration_seconds,
                metrics.format_name,
                metrics.clipped_samples,
                metrics.rms_dbfs,
                "valid",
                metrics.notes,
                now,
                now,
            ),
        )
        conn.execute(
            """
            UPDATE voice_profiles
            SET active_recording_id = ?, status = 'active', updated_at = ?
            WHERE id = ?;
            """,
            (rec_id, now, profile_id),
        )
        return _load_profile(conn, profile_id)


@router.post("/{profile_id}/recordings/{recording_id}/activate", response_model=VoiceProfileOut)
def activate_historical_recording(
    profile_id: str, recording_id: str, request: Request
) -> VoiceProfileOut:
    """Switch active reference recording back to an existing valid recording on the profile."""
    db = request.app.state.db
    try:
        validate_safe_id(profile_id, "profile_id")
        validate_safe_id(recording_id, "recording_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    with db.session(write=True) as conn:
        profile = conn.execute("SELECT * FROM voice_profiles WHERE id = ?;", (profile_id,)).fetchone()
        if not profile:
            raise HTTPException(status_code=404, detail=f"Voice profile '{profile_id}' not found.")
        if profile["status"] == "archived":
            raise HTTPException(status_code=409, detail="Cannot activate recordings on an archived profile.")
        if not profile["consent_confirmed"]:
            raise HTTPException(status_code=422, detail="Voice profile lacks confirmed owner consent.")

        rec = conn.execute(
            "SELECT * FROM voice_profile_recordings WHERE id = ? AND profile_id = ?;",
            (recording_id, profile_id),
        ).fetchone()
        if not rec:
            raise HTTPException(
                status_code=404, detail=f"Recording '{recording_id}' not found on profile '{profile_id}'."
            )
        if rec["validation_status"] != "valid":
            raise HTTPException(status_code=422, detail="Selected recording failed validation.")
        if not rec["reference_transcript"] or not rec["reference_transcript"].strip():
            raise HTTPException(status_code=422, detail="Selected recording has an empty transcript.")
        if not rec["processed_wav_path"] or not Path(rec["processed_wav_path"]).exists():
            raise HTTPException(status_code=422, detail="Processed 24 kHz WAV missing on disk.")
        if not rec["original_path"] or not Path(rec["original_path"]).exists():
            raise HTTPException(status_code=422, detail="Original recording file missing on disk.")

        now = utc_now_iso()
        conn.execute(
            "UPDATE voice_profile_recordings SET is_active = 0, updated_at = ? WHERE profile_id = ?;",
            (now, profile_id),
        )
        conn.execute(
            "UPDATE voice_profile_recordings SET is_active = 1, updated_at = ? WHERE id = ? AND profile_id = ?;",
            (now, recording_id, profile_id),
        )
        conn.execute(
            """
            UPDATE voice_profiles
            SET active_recording_id = ?, status = 'active', updated_at = ?
            WHERE id = ?;
            """,
            (recording_id, now, profile_id),
        )
        return _load_profile(conn, profile_id)


@router.put("/{profile_id}/transcript", response_model=VoiceProfileOut)
def update_transcript(
    profile_id: str, payload: TranscriptUpdateRequest, request: Request
) -> VoiceProfileOut:
    db = request.app.state.db
    try:
        validate_safe_id(profile_id, "profile_id")
        if payload.recording_id:
            validate_safe_id(payload.recording_id, "recording_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    with db.session(write=True) as conn:
        profile = conn.execute("SELECT * FROM voice_profiles WHERE id = ?;", (profile_id,)).fetchone()
        if not profile:
            raise HTTPException(status_code=404, detail=f"Voice profile '{profile_id}' not found.")
        rec_id = payload.recording_id or profile["active_recording_id"]
        if not rec_id:
            raise HTTPException(status_code=422, detail="No recording available on this profile.")
        rec = conn.execute(
            "SELECT id FROM voice_profile_recordings WHERE id = ? AND profile_id = ?;",
            (rec_id, profile_id),
        ).fetchone()
        if not rec:
            raise HTTPException(status_code=404, detail=f"Recording '{rec_id}' not found on profile '{profile_id}'.")

        now = utc_now_iso()
        conn.execute(
            "UPDATE voice_profile_recordings SET reference_transcript = ?, updated_at = ? WHERE id = ?;",
            (payload.reference_transcript.strip(), now, rec_id),
        )
        conn.execute("UPDATE voice_profiles SET updated_at = ? WHERE id = ?;", (now, profile_id))
        return _load_profile(conn, profile_id)


@router.get("/{profile_id}/validate", response_model=ProfileValidationResponse)
def validate_profile_readiness(profile_id: str, request: Request) -> ProfileValidationResponse:
    db = request.app.state.db
    try:
        validate_safe_id(profile_id, "profile_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    reasons: list[str] = []
    with db.session(write=False) as conn:
        profile = conn.execute("SELECT * FROM voice_profiles WHERE id = ?;", (profile_id,)).fetchone()
        if not profile:
            raise HTTPException(status_code=404, detail=f"Voice profile '{profile_id}' not found.")
        if profile["status"] == "archived":
            reasons.append("Profile is archived.")
        if not profile["consent_confirmed"]:
            reasons.append("Voice-owner consent is not confirmed.")
        rec_id = profile["active_recording_id"]
        if not rec_id:
            reasons.append("No active reference recording uploaded.")
        else:
            rec = conn.execute(
                "SELECT * FROM voice_profile_recordings WHERE id = ? AND profile_id = ?;",
                (rec_id, profile_id),
            ).fetchone()
            if not rec:
                reasons.append("Active recording metadata missing.")
            else:
                if rec["validation_status"] != "valid":
                    reasons.append(f"Recording validation status is '{rec['validation_status']}'.")
                if not rec["reference_transcript"] or not rec["reference_transcript"].strip():
                    reasons.append("Reference transcript is empty.")
                if not rec["processed_wav_path"] or not Path(rec["processed_wav_path"]).exists():
                    reasons.append("Processed 24 kHz reference WAV file missing on disk.")
                if not rec["original_path"] or not Path(rec["original_path"]).exists():
                    reasons.append("Original reference recording file missing on disk.")

    return ProfileValidationResponse(
        profile_id=profile_id,
        ready_for_generation=len(reasons) == 0,
        reasons=reasons,
        active_recording_id=profile["active_recording_id"],
    )
