"""FastAPI application entrypoint, startup lifespan, logging, and error handling."""

from __future__ import annotations

import logging
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend.app.config import AppSettings
from backend.app.db.connection import Database
from backend.app.db.migrator import apply_migrations
from backend.app.routers import audio, health, jobs, profiles, projects, scripts
from backend.app.services.voice_engine import VoiceEngineService
from backend.app.services.worker import GenerationWorker


def _configure_logging(settings: AppSettings) -> None:
    log_file = settings.logs_dir / "backend.log"
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
        handlers=[
            logging.StreamHandler(),
            logging.FileHandler(log_file, encoding="utf-8"),
        ],
    )


def create_app(
    settings: AppSettings | None = None,
    engine_override=None,
) -> FastAPI:
    """Construct the FastAPI application with SQLite migrations, engine singleton, and worker."""
    cfg = settings or AppSettings()
    cfg.ensure_directories()
    _configure_logging(cfg)

    db = Database(cfg.db_path)
    apply_migrations(db)

    engine = engine_override if engine_override is not None else VoiceEngineService(cfg)
    worker = GenerationWorker(db=db, settings=cfg, engine=engine)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if engine_override is None and cfg.load_engine_on_startup:
            # Initialize CPU weights asynchronously in a retained thread so /health responds immediately
            engine.start_initialize_async()
        worker.start()
        try:
            yield
        finally:
            worker.stop()
            if hasattr(engine, "close"):
                engine.close()

    app = FastAPI(
        title="Personal Voice Studio API",
        version="1.0.0",
        description="Local-first Telugu & English multi-profile voice cloning backend powered by SPRING_F5 + Vocos (CPU-only).",
        lifespan=lifespan,
    )

    app.state.settings = cfg
    app.state.db = db
    app.state.engine = engine
    app.state.worker = worker

    # Allow local Next.js dev origins (Stage 9 integration)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:3000",
            "http://127.0.0.1:3000",
        ],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception):
        logging.getLogger("pvs.api").exception("Unhandled API error on %s", request.url.path)
        return JSONResponse(
            status_code=500,
            content={"detail": "Internal server error", "error_type": type(exc).__name__},
        )

    app.include_router(health.router)
    app.include_router(profiles.router)
    app.include_router(projects.router)
    app.include_router(scripts.router)
    app.include_router(jobs.router)
    app.include_router(audio.router)

    return app


app = create_app()
