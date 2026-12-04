"""Project management REST endpoints."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request

from backend.app.db.connection import utc_now_iso
from backend.app.schemas import ProjectCreate, ProjectOut, ProjectUpdate
from backend.app.services.storage import SecurityPathError, new_id, validate_safe_id


router = APIRouter(prefix="/api/v1/projects", tags=["Projects"])


def _row_to_project(row) -> ProjectOut:
    return ProjectOut(
        id=row["id"],
        name=row["name"],
        description=row["description"],
        default_profile_id=row["default_profile_id"],
        default_language=row["default_language"],
        status=row["status"],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


@router.post("", response_model=ProjectOut, status_code=201)
def create_project(payload: ProjectCreate, request: Request) -> ProjectOut:
    db = request.app.state.db
    if payload.default_profile_id:
        try:
            validate_safe_id(payload.default_profile_id, "default_profile_id")
        except SecurityPathError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    project_id = new_id("prj")
    now = utc_now_iso()
    with db.session(write=True) as conn:
        if payload.default_profile_id:
            prof = conn.execute(
                "SELECT id FROM voice_profiles WHERE id = ?;", (payload.default_profile_id,)
            ).fetchone()
            if not prof:
                raise HTTPException(
                    status_code=404, detail=f"Default profile '{payload.default_profile_id}' not found."
                )
        conn.execute(
            """
            INSERT INTO projects (
                id, name, description, default_profile_id, default_language, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?);
            """,
            (
                project_id,
                payload.name.strip(),
                payload.description.strip(),
                payload.default_profile_id,
                payload.default_language,
                now,
                now,
            ),
        )
        row = conn.execute("SELECT * FROM projects WHERE id = ?;", (project_id,)).fetchone()
        return _row_to_project(row)


@router.get("", response_model=list[ProjectOut])
def list_projects(request: Request, include_archived: bool = False) -> list[ProjectOut]:
    db = request.app.state.db
    with db.session(write=False) as conn:
        query = "SELECT * FROM projects"
        if not include_archived:
            query += " WHERE status != 'archived'"
        query += " ORDER BY created_at DESC;"
        rows = conn.execute(query).fetchall()
        return [_row_to_project(r) for r in rows]


@router.get("/{project_id}", response_model=ProjectOut)
def get_project(project_id: str, request: Request) -> ProjectOut:
    db = request.app.state.db
    try:
        validate_safe_id(project_id, "project_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    with db.session(write=False) as conn:
        row = conn.execute("SELECT * FROM projects WHERE id = ?;", (project_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail=f"Project '{project_id}' not found.")
        return _row_to_project(row)


@router.patch("/{project_id}", response_model=ProjectOut)
def update_project(project_id: str, payload: ProjectUpdate, request: Request) -> ProjectOut:
    db = request.app.state.db
    try:
        validate_safe_id(project_id, "project_id")
        if payload.default_profile_id:
            validate_safe_id(payload.default_profile_id, "default_profile_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    with db.session(write=True) as conn:
        existing = conn.execute("SELECT * FROM projects WHERE id = ?;", (project_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail=f"Project '{project_id}' not found.")
        if payload.default_profile_id:
            prof = conn.execute(
                "SELECT id FROM voice_profiles WHERE id = ?;", (payload.default_profile_id,)
            ).fetchone()
            if not prof:
                raise HTTPException(
                    status_code=404, detail=f"Default profile '{payload.default_profile_id}' not found."
                )

        name = payload.name.strip() if payload.name is not None else existing["name"]
        desc = payload.description.strip() if payload.description is not None else existing["description"]
        def_prof = (
            payload.default_profile_id
            if payload.default_profile_id is not None
            else existing["default_profile_id"]
        )
        def_lang = payload.default_language if payload.default_language is not None else existing["default_language"]

        conn.execute(
            """
            UPDATE projects
            SET name = ?, description = ?, default_profile_id = ?, default_language = ?, updated_at = ?
            WHERE id = ?;
            """,
            (name, desc, def_prof, def_lang, utc_now_iso(), project_id),
        )
        row = conn.execute("SELECT * FROM projects WHERE id = ?;", (project_id,)).fetchone()
        return _row_to_project(row)


@router.post("/{project_id}/archive", response_model=ProjectOut)
def archive_project(project_id: str, request: Request) -> ProjectOut:
    db = request.app.state.db
    try:
        validate_safe_id(project_id, "project_id")
    except SecurityPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    with db.session(write=True) as conn:
        existing = conn.execute("SELECT id FROM projects WHERE id = ?;", (project_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail=f"Project '{project_id}' not found.")
        conn.execute(
            "UPDATE projects SET status = 'archived', updated_at = ? WHERE id = ?;",
            (utc_now_iso(), project_id),
        )
        row = conn.execute("SELECT * FROM projects WHERE id = ?;", (project_id,)).fetchone()
        return _row_to_project(row)
