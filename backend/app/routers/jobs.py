"""Long-form generation job submission, progress polling, retry, regeneration, and cancellation."""

from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, HTTPException, Request

from backend.app.db.connection import utc_now_iso
from backend.app.schemas import (
    GeneratedAudioOut,
    GenerationJobOut,
    GenerationSegmentOut,
    JobCreateRequest,
)
from backend.app.services.chunker import chunk_script_text
from backend.app.services.storage import SecurityPathError, new_id, validate_safe_id
from backend.app.services.text_service import validate_supported_tts_script


router = APIRouter(prefix="/api/v1/jobs", tags=["Generation Jobs"])


def _row_to_job(conn, row) -> GenerationJobOut:
    total = int(row["total_segments"] or 0)
    completed = int(row["completed_segments"] or 0)
    progress = round((completed / total) * 100.0, 2) if total > 0 else 0.0
    aud_row = conn.execute("SELECT * FROM generated_audio WHERE job_id = ?;", (row["id"],)).fetchone()
    audio_out = (
        GeneratedAudioOut(
            id=aud_row["id"],
            job_id=aud_row["job_id"],
            project_id=aud_row["project_id"],
            profile_id=aud_row["profile_id"],
            duration_seconds=float(aud_row["duration_seconds"]),
            sample_rate=int(aud_row["sample_rate"]),
            channels=int(aud_row["channels"]),
            format=aud_row["format"],
            rms_dbfs=aud_row["rms_dbfs"],
            peak_amplitude=aud_row["peak_amplitude"],
            created_at=aud_row["created_at"],
        )
        if aud_row
        else None
    )
    return GenerationJobOut(
        id=row["id"],
        project_id=row["project_id"],
        script_id=row["script_id"],
        profile_id=row["profile_id"],
        recording_id=row["recording_id"],
        language=row["language"],
        text_source=row["text_source"],
        chunk_max_chars=int(row["chunk_max_chars"]),
        pause_ms=int(row["pause_ms"]),
        status=row["status"],
        total_segments=total,
        completed_segments=completed,
        failed_segments=int(row["failed_segments"] or 0),
        progress_percent=progress,
        cancel_requested=bool(row["cancel_requested"]),
        error_message=row["error_message"],
        created_at=row["created_at"],
        started_at=row["started_at"],
        completed_at=row["completed_at"],
        updated_at=row["updated_at"],
        generated_audio=audio_out,
    )


def _row_to_segment(row) -> GenerationSegmentOut:
    return GenerationSegmentOut(
        id=row["id"],
        job_id=row["job_id"],
        segment_index=int(row["segment_index"]),
        text_chunk=row["text_chunk"],
        status=row["status"],
        duration_seconds=row["duration_seconds"],
        generation_time_seconds=row["generation_time_seconds"],
        attempt_count=int(row["attempt_count"] or 0),
        error_message=row["error_message"],
        updated_at=row["updated_at"],
    )


@router.post("", response_model=GenerationJobOut, status_code=201)
def submit_generation_job(payload: JobCreateRequest, request: Request) -> GenerationJobOut:
    engine = request.app.state.engine
    worker = request.app.state.worker
    db = request.app.state.db

    if not engine.ready:
        raise HTTPException(
            status_code=503,
            detail=f"Voice engine is not ready ({engine.status}): {engine.error_message or 'unavailable'}",
        )

    try:
        validate_safe_id(payload.project_id, "project_id")
        validate_safe_id(payload.script_id, "script_id")
        validate_safe_id(payload.profile_id, "profile_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    job_id = new_id("job")
    now = utc_now_iso()

    with db.session(write=True) as conn:
        proj = conn.execute("SELECT * FROM projects WHERE id = ?;", (payload.project_id,)).fetchone()
        if not proj:
            raise HTTPException(status_code=404, detail=f"Project '{payload.project_id}' not found.")
        if proj["status"] == "archived":
            raise HTTPException(status_code=409, detail="Cannot submit jobs to an archived project.")

        scr = conn.execute(
            "SELECT * FROM scripts WHERE id = ? AND project_id = ?;",
            (payload.script_id, payload.project_id),
        ).fetchone()
        if not scr:
            raise HTTPException(
                status_code=404,
                detail=f"Script '{payload.script_id}' not found inside project '{payload.project_id}'.",
            )

        prof = conn.execute("SELECT * FROM voice_profiles WHERE id = ?;", (payload.profile_id,)).fetchone()
        if not prof:
            raise HTTPException(status_code=404, detail=f"Voice profile '{payload.profile_id}' not found.")
        if prof["status"] == "archived":
            raise HTTPException(status_code=409, detail="Cannot generate using an archived voice profile.")
        if not prof["consent_confirmed"]:
            raise HTTPException(status_code=422, detail="Voice profile lacks confirmed voice-owner consent.")
        rec_id = prof["active_recording_id"]
        if not rec_id:
            raise HTTPException(status_code=422, detail="Voice profile has no active reference recording.")

        rec = conn.execute(
            "SELECT * FROM voice_profile_recordings WHERE id = ? AND profile_id = ?;",
            (rec_id, payload.profile_id),
        ).fetchone()
        if not rec or rec["validation_status"] != "valid":
            raise HTTPException(status_code=422, detail="Active profile recording is invalid.")
        if not rec["reference_transcript"] or not rec["reference_transcript"].strip():
            raise HTTPException(status_code=422, detail="Active profile recording lacks a reference transcript.")
        if not rec["processed_wav_path"] or not Path(rec["processed_wav_path"]).exists():
            raise HTTPException(status_code=422, detail="Processed 24 kHz reference WAV missing on disk.")

        text_to_speak = scr["original_text"] if payload.text_source == "original" else scr["edited_text"]
        try:
            validate_supported_tts_script(text_to_speak, payload.language)
            chunks = chunk_script_text(text_to_speak, max_chars=payload.chunk_max_chars)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        conn.execute(
            """
            INSERT INTO generation_jobs (
                id, project_id, script_id, profile_id, recording_id, language,
                text_source, chunk_max_chars, pause_ms, status, total_segments,
                completed_segments, failed_segments, cancel_requested, error_message,
                created_at, started_at, completed_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, 0, 0, 0, NULL, ?, NULL, NULL, ?);
            """,
            (
                job_id,
                payload.project_id,
                payload.script_id,
                payload.profile_id,
                rec_id,
                payload.language,
                payload.text_source,
                payload.chunk_max_chars,
                payload.pause_ms,
                len(chunks),
                now,
                now,
            ),
        )

        for idx, chunk in enumerate(chunks):
            conn.execute(
                """
                INSERT INTO generation_segments (
                    id, job_id, segment_index, text_chunk, status, attempt_count, created_at, updated_at
                ) VALUES (?, ?, ?, ?, 'pending', 0, ?, ?);
                """,
                (new_id("seg"), job_id, idx, chunk, now, now),
            )

        row = conn.execute("SELECT * FROM generation_jobs WHERE id = ?;", (job_id,)).fetchone()
        job_out = _row_to_job(conn, row)

    worker.enqueue(job_id)
    return job_out


@router.get("", response_model=list[GenerationJobOut])
def list_jobs(request: Request, project_id: str | None = None) -> list[GenerationJobOut]:
    db = request.app.state.db
    if project_id:
        try:
            validate_safe_id(project_id, "project_id")
        except SecurityPathError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    with db.session(write=False) as conn:
        if project_id:
            rows = conn.execute(
                "SELECT * FROM generation_jobs WHERE project_id = ? ORDER BY created_at DESC;",
                (project_id,),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM generation_jobs ORDER BY created_at DESC;").fetchall()
        return [_row_to_job(conn, r) for r in rows]


@router.get("/{job_id}", response_model=GenerationJobOut)
def get_job(job_id: str, request: Request) -> GenerationJobOut:
    db = request.app.state.db
    try:
        validate_safe_id(job_id, "job_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    with db.session(write=False) as conn:
        row = conn.execute("SELECT * FROM generation_jobs WHERE id = ?;", (job_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")
        return _row_to_job(conn, row)


@router.get("/{job_id}/progress")
def get_job_progress(job_id: str, request: Request) -> dict:
    job = get_job(job_id, request)
    return {
        "job_id": job.id,
        "status": job.status,
        "total_segments": job.total_segments,
        "completed_segments": job.completed_segments,
        "failed_segments": job.failed_segments,
        "progress_percent": job.progress_percent,
        "error_message": job.error_message,
    }


@router.get("/{job_id}/segments", response_model=list[GenerationSegmentOut])
def list_job_segments(job_id: str, request: Request) -> list[GenerationSegmentOut]:
    db = request.app.state.db
    try:
        validate_safe_id(job_id, "job_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    with db.session(write=False) as conn:
        job = conn.execute("SELECT id FROM generation_jobs WHERE id = ?;", (job_id,)).fetchone()
        if not job:
            raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")
        rows = conn.execute(
            "SELECT * FROM generation_segments WHERE job_id = ? ORDER BY segment_index ASC;",
            (job_id,),
        ).fetchall()
        return [_row_to_segment(r) for r in rows]


@router.post("/{job_id}/retry-failed", response_model=GenerationJobOut)
def retry_failed_sections(job_id: str, request: Request) -> GenerationJobOut:
    engine = request.app.state.engine
    worker = request.app.state.worker
    db = request.app.state.db
    if not engine.ready:
        raise HTTPException(status_code=503, detail="Voice engine is not ready.")

    try:
        validate_safe_id(job_id, "job_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    with db.session(write=True) as conn:
        job = conn.execute("SELECT * FROM generation_jobs WHERE id = ?;", (job_id,)).fetchone()
        if not job:
            raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")
        if job["status"] == "running":
            raise HTTPException(status_code=409, detail="Job is already running.")

        now = utc_now_iso()
        cur = conn.execute(
            """
            UPDATE generation_segments
            SET status = 'pending', error_message = NULL, updated_at = ?
            WHERE job_id = ? AND status IN ('failed', 'cancelled');
            """,
            (now, job_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=409, detail="No failed or cancelled segments to retry.")

        conn.execute(
            """
            UPDATE generation_jobs
            SET status = 'queued', cancel_requested = 0, failed_segments = 0, error_message = NULL, updated_at = ?
            WHERE id = ?;
            """,
            (now, job_id),
        )
        row = conn.execute("SELECT * FROM generation_jobs WHERE id = ?;", (job_id,)).fetchone()
        out = _row_to_job(conn, row)

    worker.enqueue(job_id)
    return out


@router.post("/{job_id}/segments/{segment_index}/regenerate", response_model=GenerationJobOut)
def regenerate_single_segment(job_id: str, segment_index: int, request: Request) -> GenerationJobOut:
    engine = request.app.state.engine
    worker = request.app.state.worker
    db = request.app.state.db
    if not engine.ready:
        raise HTTPException(status_code=503, detail="Voice engine is not ready.")

    try:
        validate_safe_id(job_id, "job_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    with db.session(write=True) as conn:
        job = conn.execute("SELECT * FROM generation_jobs WHERE id = ?;", (job_id,)).fetchone()
        if not job:
            raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")
        if job["status"] == "running":
            raise HTTPException(status_code=409, detail="Job is currently running.")

        seg = conn.execute(
            "SELECT * FROM generation_segments WHERE job_id = ? AND segment_index = ?;",
            (job_id, segment_index),
        ).fetchone()
        if not seg:
            raise HTTPException(
                status_code=404, detail=f"Segment index {segment_index} not found on job '{job_id}'."
            )

        now = utc_now_iso()
        conn.execute(
            """
            UPDATE generation_segments
            SET status = 'pending', audio_path = NULL, duration_seconds = NULL,
                generation_time_seconds = NULL, error_message = NULL, updated_at = ?
            WHERE id = ?;
            """,
            (now, seg["id"]),
        )
        counts = conn.execute(
            "SELECT SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed FROM generation_segments WHERE job_id = ?;",
            (job_id,),
        ).fetchone()
        conn.execute(
            """
            UPDATE generation_jobs
            SET status = 'queued', cancel_requested = 0, completed_segments = ?,
                failed_segments = 0, error_message = NULL, updated_at = ?
            WHERE id = ?;
            """,
            (int(counts["completed"] or 0), now, job_id),
        )
        row = conn.execute("SELECT * FROM generation_jobs WHERE id = ?;", (job_id,)).fetchone()
        out = _row_to_job(conn, row)

    worker.enqueue(job_id)
    return out


@router.post("/{job_id}/cancel", response_model=GenerationJobOut)
def cancel_job(job_id: str, request: Request) -> GenerationJobOut:
    db = request.app.state.db
    try:
        validate_safe_id(job_id, "job_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    with db.session(write=True) as conn:
        job = conn.execute("SELECT * FROM generation_jobs WHERE id = ?;", (job_id,)).fetchone()
        if not job:
            raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")
        if job["status"] in ("completed", "failed", "cancelled"):
            raise HTTPException(status_code=409, detail=f"Cannot cancel job in '{job['status']}' state.")

        now = utc_now_iso()
        if job["status"] == "queued":
            conn.execute(
                "UPDATE generation_segments SET status = 'cancelled', updated_at = ? WHERE job_id = ? AND status = 'pending';",
                (now, job_id),
            )
            conn.execute(
                "UPDATE generation_jobs SET status = 'cancelled', cancel_requested = 1, updated_at = ? WHERE id = ?;",
                (now, job_id),
            )
        else:
            conn.execute(
                "UPDATE generation_jobs SET cancel_requested = 1, updated_at = ? WHERE id = ?;",
                (now, job_id),
            )
        row = conn.execute("SELECT * FROM generation_jobs WHERE id = ?;", (job_id,)).fetchone()
        return _row_to_job(conn, row)
