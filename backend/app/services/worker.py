"""Single-worker background job queue with SQLite persistence, crash recovery, and stitching."""

from __future__ import annotations

import logging
import queue
import threading
import time
from pathlib import Path

from backend.app.config import AppSettings
from backend.app.db.connection import Database, utc_now_iso
from backend.app.services.audio_utils import stitch_segments_and_export
from backend.app.services.storage import new_id


logger = logging.getLogger("pvs.worker")


class GenerationWorker:
    """Serial background worker processing long-form TTS jobs and segment retries."""

    def __init__(self, db: Database, settings: AppSettings, engine) -> None:
        self.db = db
        self.settings = settings
        self.engine = engine
        self._queue: queue.Queue[str] = queue.Queue()
        self._enqueued_jobs: set[str] = set()
        self._queue_lock = threading.Lock()
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None

    def start(self) -> None:
        """Recover any interrupted jobs from SQLite and start the single worker thread."""
        self.recover_interrupted_jobs()
        if self._thread is not None and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._thread = threading.Thread(target=self._run_loop, name="pvs-worker", daemon=True)
        self._thread.start()
        logger.info("Background generation worker started")

    def stop(self, timeout_s: float = 5.0) -> None:
        """Signal the worker thread to exit cleanly."""
        self._stop_event.set()
        self._queue.put("__STOP__")
        if self._thread is not None and self._thread.is_alive():
            self._thread.join(timeout=timeout_s)

    def enqueue(self, job_id: str) -> bool:
        """Enqueue a job ID if not already queued/active in memory (prevents duplicate execution)."""
        with self._queue_lock:
            if job_id in self._enqueued_jobs:
                return False
            self._enqueued_jobs.add(job_id)
            self._queue.put(job_id)
            return True

    def recover_interrupted_jobs(self) -> list[str]:
        """Reset interrupted running jobs/segments back to queued/pending and re-enqueue them."""
        recovered: list[str] = []
        now = utc_now_iso()
        with self.db.session(write=True) as conn:
            conn.execute(
                """
                UPDATE generation_segments
                SET status = 'pending', updated_at = ?
                WHERE status = 'running';
                """,
                (now,),
            )
            rows = conn.execute(
                """
                SELECT id FROM generation_jobs
                WHERE status IN ('queued', 'running') AND cancel_requested = 0
                ORDER BY created_at ASC;
                """
            ).fetchall()
            for row in rows:
                job_id = row["id"]
                conn.execute(
                    "UPDATE generation_jobs SET status = 'queued', updated_at = ? WHERE id = ?;",
                    (now, job_id),
                )
                recovered.append(job_id)

        for job_id in recovered:
            self.enqueue(job_id)
        if recovered:
            logger.info("Recovered %d interrupted jobs from SQLite", len(recovered))
        return recovered

    def _run_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                job_id = self._queue.get(timeout=0.5)
            except queue.Empty:
                continue
            if job_id == "__STOP__":
                break
            try:
                self.process_job(job_id)
            except Exception:
                logger.exception("Unhandled error processing job %s", job_id)
            finally:
                with self._queue_lock:
                    self._enqueued_jobs.discard(job_id)
                self._queue.task_done()

    def _refresh_job_counts(self, conn, job_id: str) -> tuple[int, int, int]:
        counts = conn.execute(
            """
            SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
                SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed
            FROM generation_segments
            WHERE job_id = ?;
            """,
            (job_id,),
        ).fetchone()
        total = int(counts["total"] or 0)
        completed = int(counts["completed"] or 0)
        failed = int(counts["failed"] or 0)
        conn.execute(
            """
            UPDATE generation_jobs
            SET total_segments = ?, completed_segments = ?, failed_segments = ?, updated_at = ?
            WHERE id = ?;
            """,
            (total, completed, failed, utc_now_iso(), job_id),
        )
        return total, completed, failed

    def process_job(self, job_id: str) -> None:
        """Process all pending segments of a job sequentially and stitch final outputs if complete."""
        while getattr(self.engine, "status", None) == "initializing" and not self._stop_event.is_set():
            time.sleep(0.25)
        if self._stop_event.is_set():
            return

        with self.db.session(write=True) as conn:
            job = conn.execute(
                """
                SELECT j.*, r.processed_wav_path, r.reference_transcript
                FROM generation_jobs j
                JOIN voice_profile_recordings r ON r.id = j.recording_id
                WHERE j.id = ?;
                """,
                (job_id,),
            ).fetchone()
            if not job:
                return
            if job["cancel_requested"] == 1 or job["status"] == "cancelled":
                conn.execute(
                    "UPDATE generation_jobs SET status = 'cancelled', updated_at = ? WHERE id = ?;",
                    (utc_now_iso(), job_id),
                )
                return

            now = utc_now_iso()
            conn.execute(
                """
                UPDATE generation_jobs
                SET status = 'running', started_at = COALESCE(started_at, ?), error_message = NULL, updated_at = ?
                WHERE id = ?;
                """,
                (now, now, job_id),
            )
            segments = conn.execute(
                """
                SELECT * FROM generation_segments
                WHERE job_id = ?
                ORDER BY segment_index ASC;
                """,
                (job_id,),
            ).fetchall()

        ref_wav_path = Path(job["processed_wav_path"])
        ref_transcript = job["reference_transcript"]
        language = job["language"]
        job_dir = self.settings.generation_jobs_dir / job_id / "segments"
        job_dir.mkdir(parents=True, exist_ok=True)

        for seg in segments:
            # Check cancellation between segments
            with self.db.session(write=False) as conn:
                cur_job = conn.execute(
                    "SELECT cancel_requested FROM generation_jobs WHERE id = ?;", (job_id,)
                ).fetchone()
            if cur_job and cur_job["cancel_requested"] == 1:
                with self.db.session(write=True) as conn:
                    conn.execute(
                        "UPDATE generation_segments SET status = 'cancelled', updated_at = ? WHERE job_id = ? AND status = 'pending';",
                        (utc_now_iso(), job_id),
                    )
                    self._refresh_job_counts(conn, job_id)
                    conn.execute(
                        "UPDATE generation_jobs SET status = 'cancelled', updated_at = ? WHERE id = ?;",
                        (utc_now_iso(), job_id),
                    )
                return

            # Skip already-completed segments whose WAV file still exists on disk
            if seg["status"] == "completed" and seg["audio_path"] and Path(seg["audio_path"]).exists():
                continue

            seg_id = seg["id"]
            seg_idx = seg["segment_index"]
            seg_wav = job_dir / f"seg_{seg_idx:04d}.wav"

            with self.db.session(write=True) as conn:
                conn.execute(
                    """
                    UPDATE generation_segments
                    SET status = 'running', attempt_count = attempt_count + 1, error_message = NULL, updated_at = ?
                    WHERE id = ?;
                    """,
                    (utc_now_iso(), seg_id),
                )

            t0 = time.perf_counter()
            try:
                dur = self.engine.synthesize_segment(
                    ref_wav_path=ref_wav_path,
                    ref_transcript=ref_transcript,
                    gen_text=seg["text_chunk"],
                    language=language,
                    output_wav_path=seg_wav,
                )
                gen_s = round(time.perf_counter() - t0, 3)
                with self.db.session(write=True) as conn:
                    conn.execute(
                        """
                        UPDATE generation_segments
                        SET status = 'completed', audio_path = ?, duration_seconds = ?,
                            generation_time_seconds = ?, error_message = NULL, updated_at = ?
                        WHERE id = ?;
                        """,
                        (str(seg_wav), dur, gen_s, utc_now_iso(), seg_id),
                    )
                    self._refresh_job_counts(conn, job_id)
            except Exception as exc:
                gen_s = round(time.perf_counter() - t0, 3)
                err = f"{type(exc).__name__}: {exc}"
                logger.warning("Segment %s (%s) failed: %s", seg_id, job_id, err)
                with self.db.session(write=True) as conn:
                    conn.execute(
                        """
                        UPDATE generation_segments
                        SET status = 'failed', generation_time_seconds = ?, error_message = ?, updated_at = ?
                        WHERE id = ?;
                        """,
                        (gen_s, err, utc_now_iso(), seg_id),
                    )
                    self._refresh_job_counts(conn, job_id)

        # Finalize: check all segment statuses and stitch if 100% completed
        with self.db.session(write=True) as conn:
            total, completed, failed = self._refresh_job_counts(conn, job_id)
            if failed > 0:
                final_status = "partial_failed" if completed > 0 else "failed"
                conn.execute(
                    """
                    UPDATE generation_jobs
                    SET status = ?, error_message = ?, updated_at = ?
                    WHERE id = ?;
                    """,
                    (final_status, f"{failed} of {total} segments failed.", utc_now_iso(), job_id),
                )
                return

            seg_rows = conn.execute(
                """
                SELECT audio_path, text_chunk FROM generation_segments
                WHERE job_id = ? AND status = 'completed'
                ORDER BY segment_index ASC;
                """,
                (job_id,),
            ).fetchall()

        try:
            stitched = stitch_segments_and_export(
                segments=[(Path(r["audio_path"]), r["text_chunk"]) for r in seg_rows],
                pause_ms=int(job["pause_ms"]),
                wav_out=self.settings.generated_audio_dir / f"{job_id}.wav",
                mp3_out=self.settings.exports_dir / f"{job_id}.mp3",
                srt_out=self.settings.exports_dir / f"{job_id}.srt",
            )
            now = utc_now_iso()
            with self.db.session(write=True) as conn:
                existing = conn.execute(
                    "SELECT id FROM generated_audio WHERE job_id = ?;", (job_id,)
                ).fetchone()
                audio_id = existing["id"] if existing else new_id("aud")
                if existing:
                    conn.execute(
                        """
                        UPDATE generated_audio
                        SET wav_path = ?, mp3_path = ?, srt_path = ?, duration_seconds = ?,
                            sample_rate = ?, channels = ?, format = ?, rms_dbfs = ?,
                            peak_amplitude = ?, updated_at = ?
                        WHERE id = ?;
                        """,
                        (
                            str(stitched.wav_path),
                            str(stitched.mp3_path),
                            str(stitched.srt_path),
                            stitched.duration_seconds,
                            stitched.sample_rate,
                            stitched.channels,
                            stitched.format_name,
                            stitched.rms_dbfs,
                            stitched.peak_amplitude,
                            now,
                            audio_id,
                        ),
                    )
                else:
                    conn.execute(
                        """
                        INSERT INTO generated_audio (
                            id, job_id, project_id, profile_id, wav_path, mp3_path, srt_path,
                            duration_seconds, sample_rate, channels, format, rms_dbfs,
                            peak_amplitude, created_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                        """,
                        (
                            audio_id,
                            job_id,
                            job["project_id"],
                            job["profile_id"],
                            str(stitched.wav_path),
                            str(stitched.mp3_path),
                            str(stitched.srt_path),
                            stitched.duration_seconds,
                            stitched.sample_rate,
                            stitched.channels,
                            stitched.format_name,
                            stitched.rms_dbfs,
                            stitched.peak_amplitude,
                            now,
                            now,
                        ),
                    )
                conn.execute(
                    """
                    UPDATE generation_jobs
                    SET status = 'completed', completed_at = ?, error_message = NULL, updated_at = ?
                    WHERE id = ?;
                    """,
                    (now, now, job_id),
                )
        except Exception as exc:
            err = f"Stitch/export failed: {type(exc).__name__}: {exc}"
            logger.exception("Stitching failed for job %s", job_id)
            with self.db.session(write=True) as conn:
                conn.execute(
                    "UPDATE generation_jobs SET status = 'failed', error_message = ?, updated_at = ? WHERE id = ?;",
                    (err, utc_now_iso(), job_id),
                )
