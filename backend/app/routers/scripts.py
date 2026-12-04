"""Script management endpoints preserving original text separately from edited text."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request

from backend.app.db.connection import utc_now_iso
from backend.app.schemas import (
    ScriptCleanupRequest,
    ScriptCleanupResponse,
    ScriptCreate,
    ScriptOut,
    ScriptUpdate,
)
from backend.app.services.storage import SecurityPathError, new_id, validate_safe_id
from backend.app.services.text_service import clean_script_text


router = APIRouter(prefix="/api/v1/scripts", tags=["Scripts"])


def _row_to_script(row) -> ScriptOut:
    return ScriptOut(
        id=row["id"],
        project_id=row["project_id"],
        title=row["title"],
        language=row["language"],
        original_text=row["original_text"],
        edited_text=row["edited_text"],
        rewrite_mode=row["rewrite_mode"],
        rewrite_notes=row["rewrite_notes"],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


@router.post("", response_model=ScriptOut, status_code=201)
def create_script(payload: ScriptCreate, request: Request) -> ScriptOut:
    db = request.app.state.db
    try:
        validate_safe_id(payload.project_id, "project_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    script_id = new_id("scr")
    now = utc_now_iso()
    original_verbatim = payload.original_text
    edited = payload.edited_text if payload.edited_text is not None else original_verbatim

    with db.session(write=True) as conn:
        proj = conn.execute("SELECT id FROM projects WHERE id = ?;", (payload.project_id,)).fetchone()
        if not proj:
            raise HTTPException(status_code=404, detail=f"Project '{payload.project_id}' not found.")

        conn.execute(
            """
            INSERT INTO scripts (
                id, project_id, title, language, original_text, edited_text,
                rewrite_mode, rewrite_notes, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, 'none', '', ?, ?);
            """,
            (
                script_id,
                payload.project_id,
                payload.title.strip(),
                payload.language,
                original_verbatim,
                edited,
                now,
                now,
            ),
        )
        row = conn.execute("SELECT * FROM scripts WHERE id = ?;", (script_id,)).fetchone()
        return _row_to_script(row)


@router.get("", response_model=list[ScriptOut])
def list_scripts(request: Request, project_id: str | None = None) -> list[ScriptOut]:
    db = request.app.state.db
    if project_id:
        try:
            validate_safe_id(project_id, "project_id")
        except SecurityPathError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    with db.session(write=False) as conn:
        if project_id:
            rows = conn.execute(
                "SELECT * FROM scripts WHERE project_id = ? ORDER BY created_at DESC;",
                (project_id,),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM scripts ORDER BY created_at DESC;").fetchall()
        return [_row_to_script(r) for r in rows]


@router.get("/{script_id}", response_model=ScriptOut)
def get_script(script_id: str, request: Request) -> ScriptOut:
    db = request.app.state.db
    try:
        validate_safe_id(script_id, "script_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    with db.session(write=False) as conn:
        row = conn.execute("SELECT * FROM scripts WHERE id = ?;", (script_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail=f"Script '{script_id}' not found.")
        return _row_to_script(row)


@router.patch("/{script_id}", response_model=ScriptOut)
def update_script(script_id: str, payload: ScriptUpdate, request: Request) -> ScriptOut:
    db = request.app.state.db
    try:
        validate_safe_id(script_id, "script_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    with db.session(write=True) as conn:
        existing = conn.execute("SELECT * FROM scripts WHERE id = ?;", (script_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail=f"Script '{script_id}' not found.")

        title = payload.title.strip() if payload.title is not None else existing["title"]
        lang = payload.language if payload.language is not None else existing["language"]
        edited = payload.edited_text if payload.edited_text is not None else existing["edited_text"]

        conn.execute(
            """
            UPDATE scripts
            SET title = ?, language = ?, edited_text = ?, updated_at = ?
            WHERE id = ?;
            """,
            (title, lang, edited, utc_now_iso(), script_id),
        )
        row = conn.execute("SELECT * FROM scripts WHERE id = ?;", (script_id,)).fetchone()
        return _row_to_script(row)


@router.post("/{script_id}/cleanup", response_model=ScriptCleanupResponse)
def cleanup_script(script_id: str, payload: ScriptCleanupRequest, request: Request) -> ScriptCleanupResponse:
    db = request.app.state.db
    try:
        validate_safe_id(script_id, "script_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    with db.session(write=True) as conn:
        existing = conn.execute("SELECT * FROM scripts WHERE id = ?;", (script_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail=f"Script '{script_id}' not found.")
        src_text = existing["original_text"] if payload.source == "original" else existing["edited_text"]
        cleaned, notes = clean_script_text(src_text, mode=payload.mode)
        if payload.apply_to_edited:
            conn.execute(
                """
                UPDATE scripts
                SET edited_text = ?, rewrite_mode = ?, rewrite_notes = ?, updated_at = ?
                WHERE id = ?;
                """,
                (cleaned, payload.mode, notes, utc_now_iso(), script_id),
            )
        return ScriptCleanupResponse(
            script_id=script_id,
            mode=payload.mode,
            preview_text=cleaned,
            notes=notes,
            applied=payload.apply_to_edited,
        )


@router.delete("/{script_id}", status_code=204)
def delete_script(script_id: str, request: Request) -> None:
    db = request.app.state.db
    try:
        validate_safe_id(script_id, "script_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    with db.session(write=True) as conn:
        existing = conn.execute("SELECT id FROM scripts WHERE id = ?;", (script_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail=f"Script '{script_id}' not found.")
        active_jobs = conn.execute(
            "SELECT id FROM generation_jobs WHERE script_id = ? AND status IN ('queued', 'running');",
            (script_id,),
        ).fetchone()
        if active_jobs:
            raise HTTPException(
                status_code=409,
                detail="Cannot delete script while active generation jobs reference it.",
            )
        conn.execute("DELETE FROM scripts WHERE id = ?;", (script_id,))
