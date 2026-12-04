"""Audio playback, section preview, and WAV/MP3/SRT download endpoints."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse

from backend.app.services.storage import SecurityPathError, resolve_within_base, validate_safe_id


router = APIRouter(prefix="/api/v1/audio", tags=["Audio & Exports"])


@router.get("/jobs/{job_id}/segments/{segment_index}")
def preview_segment_audio(job_id: str, segment_index: int, request: Request) -> FileResponse:
    db = request.app.state.db
    settings = request.app.state.settings
    try:
        validate_safe_id(job_id, "job_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    with db.session(write=False) as conn:
        seg = conn.execute(
            "SELECT * FROM generation_segments WHERE job_id = ? AND segment_index = ?;",
            (job_id, segment_index),
        ).fetchone()
        if not seg:
            raise HTTPException(
                status_code=404, detail=f"Segment {segment_index} not found on job '{job_id}'."
            )
        if not seg["audio_path"]:
            raise HTTPException(status_code=409, detail="Segment audio has not been generated yet.")

    try:
        safe_path = resolve_within_base(settings.generation_jobs_dir, seg["audio_path"])
    except SecurityPathError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc

    if not safe_path.exists():
        raise HTTPException(status_code=404, detail="Segment audio file is missing on disk.")

    return FileResponse(
        path=str(safe_path),
        media_type="audio/wav",
        filename=f"{job_id}_seg_{segment_index:04d}.wav",
    )


def _resolve_job_export(job_id: str, kind: str, request: Request):
    db = request.app.state.db
    settings = request.app.state.settings
    try:
        validate_safe_id(job_id, "job_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    with db.session(write=False) as conn:
        aud = conn.execute("SELECT * FROM generated_audio WHERE job_id = ?;", (job_id,)).fetchone()
        if not aud:
            raise HTTPException(status_code=404, detail=f"Completed audio for job '{job_id}' not found.")

    if kind == "wav":
        raw_path, base_dir, media_type, ext = aud["wav_path"], settings.generated_audio_dir, "audio/wav", "wav"
    elif kind == "mp3":
        raw_path, base_dir, media_type, ext = aud["mp3_path"], settings.exports_dir, "audio/mpeg", "mp3"
    elif kind == "srt":
        raw_path, base_dir, media_type, ext = aud["srt_path"], settings.exports_dir, "application/x-subrip", "srt"
    else:
        raise HTTPException(status_code=400, detail="Unsupported export format.")

    if not raw_path:
        raise HTTPException(status_code=404, detail=f"Export format '{kind}' is not available for job '{job_id}'.")

    try:
        safe_path = resolve_within_base(base_dir, raw_path)
    except SecurityPathError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc

    if not safe_path.exists():
        raise HTTPException(status_code=404, detail=f"Export file missing on disk for job '{job_id}'.")

    return FileResponse(
        path=str(safe_path),
        media_type=media_type,
        filename=f"{job_id}.{ext}",
    )


@router.get("/jobs/{job_id}/wav")
def download_job_wav(job_id: str, request: Request) -> FileResponse:
    return _resolve_job_export(job_id, "wav", request)


@router.get("/jobs/{job_id}/mp3")
def download_job_mp3(job_id: str, request: Request) -> FileResponse:
    return _resolve_job_export(job_id, "mp3", request)


@router.get("/jobs/{job_id}/srt")
def download_job_srt(job_id: str, request: Request) -> FileResponse:
    return _resolve_job_export(job_id, "srt", request)
