# Personal Voice Studio — Stage 8 Backend Architecture
**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Project Owner:** Krupakar  
**Lead Architect:** ChatGPT  
**Implementation Engineer:** Google Antigravity  
**Date:** November 28, 2026  
**Workspace:** `<REPO_ROOT>`

---

## 1. System Overview

The Personal Voice Studio backend is a local-first Python + FastAPI + SQLite application designed to power multi-profile Telugu and English voice cloning using the frozen Stage 7F `SPRING_F5 + Vocos` CPU inference configuration. It exposes a clean REST contract on `http://127.0.0.1:8000` for the Stage 9 Next.js frontend without exposing Python internals or model files.

```
[Next.js Frontend (Stage 9)]
            │ HTTP / JSON / Multipart / Audio Streams
            ▼
[FastAPI Application (backend/app/main.py)]
  ├── Routers: health | profiles | projects | scripts | jobs | audio
  ├── SQLite (WAL + foreign_keys=ON): data/database/studio.db
  ├── Local Filesystem Storage: data/{voice_profiles,generation_jobs,generated_audio,exports,logs}
  └── Single Daemon Worker (backend/app/services/worker.py)
            │ Serial queue + crash recovery
            ▼
[VoiceEngineService Singleton (backend/app/services/voice_engine.py)]
  ├── Stage 7F Shims (trainer/wandb, matplotlib, torch.xpu) + Whisper guard
  └── CFM(DiT) EMA Safetensors + Local Vocos (CPU ONLY)
```

---

## 2. Directory Structure

* `requirements-backend.txt`: Approved Stage 8 backend and test dependencies (`fastapi==0.162.5`, `uvicorn==0.54.0`, `python-multipart==0.0.32`, `pytest==9.2.0`, `httpx==0.29.0`), kept separate from `requirements.txt`.
* `backend/app/config.py`: `FrozenEngineConfig` (immutable Stage 7F baseline) and `AppSettings` (`data/` subdirectories, upload/chunk limits).
* `backend/app/db/connection.py`: Thread-safe SQLite manager enabling `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, `PRAGMA busy_timeout = 5000`, and write lock serialization.
* `backend/app/db/migrator.py` & `backend/app/db/migrations/001_initial.sql`: Repeatable SQL migration runner tracking applied versions in `schema_migrations`.
* `backend/app/services/storage.py`: Safe ID validation (`^[a-zA-Z0-9_-]{1,64}$`), filename sanitization, `resolve_within_base` path traversal guard, SHA256 hashing, and extension whitelist (`.wav`, `.mp3`, `.mp4`, `.m4a`, `.flac`, `.ogg`).
* `backend/app/services/audio_utils.py`: `ffprobe` stream validation, non-destructive `ffmpeg` conversion to 24 kHz mono PCM16 WAV, RMS/peak/clipping inspection, ordered segment stitching with configurable `pause_ms`, conservative peak limiting (`> 0.95` only), 192 kbps MP3 export, and measured-duration SRT generation.
* `backend/app/services/chunker.py`: Paragraph- and sentence-aware splitter supporting English (`.!?`), Telugu (`।`, `.`, `?`, `!`), and mixed scripts without mid-word breaks.
* `backend/app/services/text_service.py`: Optional local rule-based text cleanup (`cleanup`, `natural_punctuation`), never modifying `original_text`.
* `backend/app/services/voice_engine.py`: Singleton wrapper loading `model_170000_ema.safetensors` and local `vocos-mel-24khz` once on startup on `device="cpu"`.
* `backend/app/services/worker.py`: Single serial background worker thread handling job execution, progress updates, cancellation between segments, failed-section retries, single-segment regeneration, and startup crash recovery.
* `backend/app/routers/`: `health.py`, `profiles.py`, `projects.py`, `scripts.py`, `jobs.py`, `audio.py`.
* `backend/tests/`: `test_backend_core.py` (`unittest`) and `test_api_e2e.py` (`pytest` + `TestClient`).

---

## 3. SQLite Data Model (`001_initial.sql`)

All audio binary files are stored on disk under `data/`, referenced by path and SHA256 in SQLite (no large BLOBs):

1. `schema_migrations`: Tracks applied SQL migrations.
2. `voice_profiles`: Profile metadata, `owner_label`, `consent_confirmed`, `consent_confirmed_at`, `active_recording_id`, `supported_languages`, `inference_config`, `status` (`pending | active | processing | failed | archived`).
3. `voice_profile_recordings`: Preserves every uploaded original recording path/SHA256 (`originals/`), processed 24 kHz WAV (`processed/`), `reference_transcript`, `language`, audio metrics, and `is_active` flag (previous uploads are never overwritten).
4. `projects`: Project metadata, `default_profile_id`, `default_language`, `status`.
5. `scripts`: Preserves `original_text` separately from `edited_text`, plus `language` (`en | te | mixed`) and `rewrite_mode`.
6. `generation_jobs`: Binds each job to exactly one `project_id`, `script_id`, `profile_id`, and frozen `recording_id` snapshot, tracking segment counts, `cancel_requested`, and lifecycle timestamps.
7. `generation_segments`: Per-chunk text, `segment_index`, `status`, `audio_path`, `duration_seconds`, `generation_time_seconds`, `attempt_count`, and `error_message`.
8. `generated_audio`: Stitched WAV, MP3, and SRT paths, duration, format, RMS, and peak amplitude.
9. `app_settings`: Stores frozen engine configuration metadata.

---

## 4. Reliability, Profile Isolation & Recovery

* **Profile Isolation:** Every generation job captures and binds to a single `profile_id` and its `active_recording_id` at submission time. Validation checks consent (`consent_confirmed == 1`), non-empty transcript, and on-disk WAV existence before queuing.
* **Single Worker & Crash Recovery:** Only one daemon worker runs inference through an engine lock (no duplicate model loads). On startup, `GenerationWorker.recover_interrupted_jobs()` resets any `running` jobs/segments back to `queued`/`pending` while skipping already-completed segments whose WAVs exist on disk.
* **Resilient Long-Form Processing:** Failed segments mark `partial_failed` / `failed` without discarding completed segments. Users can retry only failed segments (`POST /api/v1/jobs/{id}/retry-failed`) or regenerate any single segment (`POST /api/v1/jobs/{id}/segments/{idx}/regenerate`), triggering automatic re-stitching.
