"""Repeatable SQLite schema migration runner."""

from __future__ import annotations

import json
from pathlib import Path

from backend.app.config import FROZEN_ENGINE_CONFIG
from backend.app.db.connection import Database, utc_now_iso


MIGRATIONS_DIR = Path(__file__).resolve().parent / "migrations"


def apply_migrations(db: Database, migrations_dir: Path = MIGRATIONS_DIR) -> list[str]:
    """Apply pending SQL migrations in lexical order and seed default app settings."""
    sql_files = sorted(migrations_dir.glob("*.sql"))
    applied_now: list[str] = []

    with db.session(write=True) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS schema_migrations (
                version TEXT PRIMARY KEY,
                applied_at TEXT NOT NULL
            );
            """
        )
        rows = conn.execute("SELECT version FROM schema_migrations;").fetchall()
        already_applied = {r["version"] for r in rows}

        for sql_file in sql_files:
            version = sql_file.stem
            if version in already_applied:
                continue
            sql = sql_file.read_text(encoding="utf-8")
            conn.executescript(sql)
            conn.execute("PRAGMA foreign_keys = ON;")
            conn.execute(
                "INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?);",
                (version, utc_now_iso()),
            )
            applied_now.append(version)

        now = utc_now_iso()
        conn.execute(
            """
            INSERT OR IGNORE INTO app_settings (key, value, updated_at)
            VALUES (?, ?, ?);
            """,
            (
                "frozen_engine_config",
                json.dumps(
                    {
                        "model": FROZEN_ENGINE_CONFIG.model_name,
                        "vocoder": FROZEN_ENGINE_CONFIG.vocoder_name,
                        "device": FROZEN_ENGINE_CONFIG.device,
                        "cfg_strength": FROZEN_ENGINE_CONFIG.cfg_strength,
                        "nfe_step": FROZEN_ENGINE_CONFIG.nfe_step,
                        "sway_sampling_coef": FROZEN_ENGINE_CONFIG.sway_sampling_coef,
                        "speed": FROZEN_ENGINE_CONFIG.speed,
                        "ode_method": FROZEN_ENGINE_CONFIG.ode_method,
                        "use_ema": FROZEN_ENGINE_CONFIG.use_ema,
                        "sample_rate": FROZEN_ENGINE_CONFIG.sample_rate,
                    }
                ),
                now,
            ),
        )

    return applied_now
