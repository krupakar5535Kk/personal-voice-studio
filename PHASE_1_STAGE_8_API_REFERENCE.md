# Personal Voice Studio — Stage 8 API Reference & Frontend Contract
**Base URL (Local Development):** `http://127.0.0.1:8000`  
**OpenAPI / Swagger UI:** `http://127.0.0.1:8000/docs`  
**CORS Allowed Origins:** `http://localhost:3000`, `http://127.0.0.1:3000`

---

## 1. Local Startup Procedure

Install backend dependencies separately if needed (`requirements-backend.txt`), then start Uvicorn from `.venv`:

```bash
cd "<REPO_ROOT>"
.venv/bin/uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```
*Environment flags:*
* `PVS_LOAD_ENGINE=1` (default): Loads `SPRING_F5 + Vocos` onto CPU once at startup (verified `load_duration_seconds: 17.386` during live CPU Uvicorn verification). Set `PVS_LOAD_ENGINE=0` for metadata-only dry testing.
* `PVS_DATA_DIR`: Overrides default `data/` storage root.
* Verified OpenAPI schema exposes `26` paths under `/openapi.json` and Swagger UI at `/docs`.

---

## 2. REST Endpoints Inventory

### Health & Engine
* `GET /api/v1/health` — Returns `{status, database, engine_ready, engine_status, worker_alive}`.
* `GET /api/v1/engine` — Returns engine readiness, initialization error (if any), load time, and frozen Stage 7F `frozen_config`.
* `GET /api/v1/languages` — Lists supported TTS languages (`en`, `te`) and mixed-script support metadata.

### Voice Profiles (`/api/v1/profiles`)
* `POST /api/v1/profiles` — Create profile (`display_name`, `owner_label`, `consent_confirmed: true` required). Returns `201` `VoiceProfileOut`.
* `GET /api/v1/profiles?include_archived=false` — List profiles with recording histories.
* `GET /api/v1/profiles/{profile_id}` — Retrieve single profile.
* `PATCH /api/v1/profiles/{profile_id}` — Update display name, description, owner label, consent, or languages.
* `POST /api/v1/profiles/{profile_id}/archive` — Archive profile cleanly.
* `POST /api/v1/profiles/{profile_id}/recordings` — Multipart form (`file`, `language: en|te`, `reference_transcript`). Validates file extension, 100 MB max size, `ffprobe` stream, `2.0s–120.0s` duration; preserves original under `originals/` and converts 24 kHz mono PCM16 WAV under `processed/`.
* `POST /api/v1/profiles/{profile_id}/recordings/{recording_id}/activate` — Re-activates an existing valid historical recording on the profile without re-uploading (`active_recording_id` updated, previous active flag cleared cleanly).
* `PUT /api/v1/profiles/{profile_id}/transcript` — Update transcript for active or specified `recording_id`.
* `GET /api/v1/profiles/{profile_id}/validate` — Returns `{profile_id, ready_for_generation, reasons, active_recording_id}`.

### Projects & Scripts (`/api/v1/projects`, `/api/v1/scripts`)
* `POST /api/v1/projects` — Create project (`name`, `description`, `default_profile_id`, `default_language`).
* `GET /api/v1/projects?include_archived=false` — List projects.
* `GET /api/v1/projects/{project_id}` — Retrieve project.
* `PATCH /api/v1/projects/{project_id}` — Update project metadata.
* `POST /api/v1/projects/{project_id}/archive` — Archive project.
* `POST /api/v1/scripts` — Create script (`project_id`, `title`, `language: en|te|mixed`, `original_text`, optional `edited_text`). Preserves `original_text` verbatim.
* `GET /api/v1/scripts?project_id=...` — List scripts.
* `GET /api/v1/scripts/{script_id}` — Retrieve script.
* `PATCH /api/v1/scripts/{script_id}` — Update `title`, `language`, or `edited_text` (never overwrites `original_text`).
* `POST /api/v1/scripts/{script_id}/cleanup` — Preview or apply (`apply_to_edited: true`) local rule-based whitespace/punctuation cleanup.
* `DELETE /api/v1/scripts/{script_id}` — Delete script (returns `409` if referenced by active jobs).

### Generation Jobs (`/api/v1/jobs`)
* `POST /api/v1/jobs` — Submit generation job (`project_id`, `script_id`, `profile_id`, `language: en|te`, `text_source: original|edited`, `chunk_max_chars: 300..2000` default `2000`, `pause_ms: 0..3000`). Chunks text into ordered `generation_segments` and queues on the background worker. Returns `503` if engine is not ready.
* `GET /api/v1/jobs?project_id=...` — List jobs with progress and attached `generated_audio` metadata.
* `GET /api/v1/jobs/{job_id}` — Retrieve full job details.
* `GET /api/v1/jobs/{job_id}/progress` — Lightweight polling endpoint (`status`, `total_segments`, `completed_segments`, `failed_segments`, `progress_percent`, `error_message`).
* `GET /api/v1/jobs/{job_id}/segments` — List all ordered segments and per-segment durations/errors.
* `POST /api/v1/jobs/{job_id}/retry-failed` — Re-queue only `failed` / `cancelled` segments without regenerating completed ones.
* `POST /api/v1/jobs/{job_id}/segments/{segment_index}/regenerate` — Regenerate a single segment and re-stitch final outputs.
* `POST /api/v1/jobs/{job_id}/cancel` — Cancel a queued job immediately or request cancellation between segments for a running job.

### Audio & Exports (`/api/v1/audio`)
* `GET /api/v1/audio/jobs/{job_id}/segments/{segment_index}` — Stream/download `audio/wav` for a single generated section.
* `GET /api/v1/audio/jobs/{job_id}/wav` — Download stitched 24 kHz mono PCM16 `audio/wav`.
* `GET /api/v1/audio/jobs/{job_id}/mp3` — Download stitched 192 kbps `audio/mpeg`.
* `GET /api/v1/audio/jobs/{job_id}/srt` — Download `application/x-subrip` subtitles generated from measured segment durations + pauses.

---

## 3. Example Request / Response (`POST /api/v1/jobs` & `GET /api/v1/jobs/{id}/progress`)

```json
// POST /api/v1/jobs
{
  "project_id": "prj_a1b2c3d4e5f67890",
  "script_id": "scr_1122334455667788",
  "profile_id": "vp_9988776655443322",
  "language": "te",
  "text_source": "edited",
  "chunk_max_chars": 135,
  "pause_ms": 350
}

// GET /api/v1/jobs/job_0011223344556677/progress
{
  "job_id": "job_0011223344556677",
  "status": "running",
  "total_segments": 4,
  "completed_segments": 2,
  "failed_segments": 0,
  "progress_percent": 50.0,
  "error_message": null
}
```

## 4. Error Codes
* `400 Bad Request`: Invalid ID format, path traversal blocked, unsupported file extension.
* `404 Not Found`: Missing profile, project, script, job, segment, or missing audio file on disk.
* `409 Conflict`: Archived profile/project mutation, script locked by active job, or invalid retry/cancel state transition.
* `413 Payload Too Large`: Upload exceeds 100 MB.
* `422 Unprocessable Entity`: Missing consent, empty transcript, invalid audio duration/format, or invalid parameters.
* `503 Service Unavailable`: Model engine failed initialization or is not ready.
