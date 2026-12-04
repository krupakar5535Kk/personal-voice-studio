"""Health, engine readiness, supported languages, and frozen configuration endpoints."""

from __future__ import annotations

from dataclasses import asdict

from fastapi import APIRouter, Request

from backend.app.config import FROZEN_ENGINE_CONFIG
from backend.app.schemas import EngineStatusResponse, HealthResponse


router = APIRouter(prefix="/api/v1", tags=["Health & Engine"])


@router.get("/health", response_model=HealthResponse)
def get_health(request: Request) -> HealthResponse:
    db = request.app.state.db
    engine = request.app.state.engine
    worker = request.app.state.worker
    with db.session(write=False) as conn:
        conn.execute("SELECT 1;").fetchone()
    worker_alive = bool(worker._thread is not None and worker._thread.is_alive())
    return HealthResponse(
        status="ok",
        database="ok",
        engine_ready=engine.ready,
        engine_status=engine.status,
        worker_alive=worker_alive,
    )


@router.get("/engine", response_model=EngineStatusResponse)
def get_engine_status(request: Request) -> EngineStatusResponse:
    engine = request.app.state.engine
    return EngineStatusResponse(
        ready=engine.ready,
        status=engine.status,
        error_message=engine.error_message,
        load_duration_seconds=engine.load_duration_seconds,
        frozen_config=asdict(FROZEN_ENGINE_CONFIG),
    )


@router.get("/languages")
def list_supported_languages() -> dict:
    return {
        "languages": [
            {"code": "en", "name": "English", "script": "Latin"},
            {"code": "te", "name": "Telugu", "script": "Telugu"},
        ],
        "mixed_script_supported": True,
        "explicit_language_required_for_tts": True,
    }
