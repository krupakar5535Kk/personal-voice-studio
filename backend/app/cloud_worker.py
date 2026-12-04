"""Outbound-only Mac inference worker for Personal Voice Studio cloud jobs."""

from __future__ import annotations

import argparse
import fcntl
import logging
import os
import platform
import signal
import sys
import threading
import time
from pathlib import Path
from typing import Any

from backend.app.config import AppSettings
from backend.app.services.audio_utils import convert_to_24k_mono_wav, stitch_segments_and_export
from backend.app.services.storage import new_id
from backend.app.services.text_service import validate_supported_tts_script
from backend.app.services.supabase_client import (
    MAX_CLOUD_OBJECT_BYTES,
    OUTPUT_STORAGE_BUCKET,
    REF_STORAGE_BUCKET,
    CloudCredentials,
    SupabaseWorkerClient,
    SupabaseWorkerError,
    get_configured_supabase_url,
    read_keychain_service_role_key,
    validate_owner_storage_path,
)
from backend.app.services.voice_engine import JobCancelledError, VoiceEngineService


logger = logging.getLogger("pvs.cloud_worker")


class SingleWorkerLock:
    """OS-level exclusive non-blocking flock preventing duplicate worker processes."""

    def __init__(self, lock_path: Path) -> None:
        self.lock_path = lock_path
        self._fd: int | None = None

    def acquire(self) -> bool:
        self.lock_path.parent.mkdir(parents=True, exist_ok=True)
        fd = os.open(str(self.lock_path), os.O_CREAT | os.O_RDWR, 0o600)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            os.close(fd)
            return False
        os.ftruncate(fd, 0)
        os.write(fd, f"{os.getpid()}\n".encode("ascii"))
        self._fd = fd
        return True

    def release(self) -> None:
        if self._fd is not None:
            try:
                fcntl.flock(self._fd, fcntl.LOCK_UN)
            finally:
                os.close(self._fd)
                self._fd = None


def _configure_logging(settings: AppSettings) -> None:
    settings.ensure_directories()
    log_file = settings.logs_dir / "cloud_worker.log"
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
        handlers=[
            logging.StreamHandler(),
            logging.FileHandler(log_file, encoding="utf-8"),
        ],
    )
    # Silence httpx/httpcore request URLs/headers at INFO level
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)


class CloudInferenceWorker:
    """Polls Supabase over outbound HTTPS and executes one CPU TTS job at a time."""

    def __init__(
        self,
        settings: AppSettings,
        client: SupabaseWorkerClient,
        engine: VoiceEngineService,
        worker_id: str | None = None,
        lease_seconds: int = 300,
        poll_interval_s: float = 10.0,
    ) -> None:
        self.settings = settings
        self.client = client
        self.engine = engine
        self.worker_id = worker_id or os.environ.get("PVS_WORKER_ID") or f"{platform.node()}-{os.getpid()}"
        self.lease_seconds = lease_seconds
        self.poll_interval_s = poll_interval_s
        self.stop_event = threading.Event()
        self.current_job_id: str | None = None

    def _host_info(self) -> dict[str, Any]:
        return {
            "platform": platform.system(),
            "machine": platform.machine(),
            "device": self.engine.config.device,
        }

    def validate_reference_recording_access(
        self,
        recording: dict[str, Any],
        job: dict[str, Any],
        bucket: str = REF_STORAGE_BUCKET,
    ) -> tuple[str | None, str]:
        """Strictly validate recording ownership, profile binding, and owner-scoped storage paths."""
        if bucket != REF_STORAGE_BUCKET:
            raise SupabaseWorkerError(f"Unapproved reference bucket '{bucket}'.")
        job_owner = str(job.get("owner_id") or "")
        job_profile = str(job.get("profile_id") or "")
        job_rec_id = str(job.get("recording_id") or "")

        rec_owner = str(recording.get("owner_id") or "")
        rec_profile = str(recording.get("profile_id") or "")
        rec_id = str(recording.get("id") or "")

        if not job_owner or rec_owner != job_owner:
            raise SupabaseWorkerError("Recording owner_id does not match job owner_id.")
        if not job_profile or rec_profile != job_profile:
            raise SupabaseWorkerError("Recording profile_id does not match job profile_id.")
        if not job_rec_id or rec_id != job_rec_id:
            raise SupabaseWorkerError("Recording id does not match job recording_id.")
        if recording.get("validation_status") != "valid":
            raise SupabaseWorkerError("Reference recording is not in 'valid' state.")

        storage_processed = recording.get("storage_processed_path")
        storage_original = recording.get("storage_original_path")

        validated_processed = (
            validate_owner_storage_path(storage_processed, job_owner, bucket)
            if storage_processed is not None
            else None
        )
        validated_original = validate_owner_storage_path(storage_original, job_owner, bucket)
        return validated_processed, validated_original

    def _prepare_reference_wav(
        self,
        recording: dict[str, Any],
        job: dict[str, Any],
        bucket: str = REF_STORAGE_BUCKET,
    ) -> Path:
        validated_processed, validated_original = self.validate_reference_recording_access(
            recording, job, bucket=bucket
        )
        rec_id = recording["id"]
        owner_id = job["owner_id"]
        cache_dir = self.settings.data_dir / "cloud_cache" / "references" / owner_id
        processed_local = cache_dir / f"{rec_id}_24k_mono.wav"
        if processed_local.exists() and processed_local.stat().st_size > 0:
            return processed_local

        if validated_processed:
            self.client.download_storage_object(bucket, validated_processed, processed_local)
            return processed_local

        orig_name = Path(validated_original).name
        orig_local = cache_dir / f"{rec_id}_{orig_name}"
        self.client.download_storage_object(bucket, validated_original, orig_local)
        convert_to_24k_mono_wav(orig_local, processed_local)
        return processed_local

    def process_job(self, job: dict[str, Any]) -> str:
        """Process one claimed job end-to-end and return final status."""
        job_id = job["id"]
        owner_id = job["owner_id"]
        self.current_job_id = job_id
        cancel_or_lost = threading.Event()
        lease_stop = threading.Event()

        def _lease_loop() -> None:
            while not lease_stop.wait(timeout=15.0):
                if self.stop_event.is_set():
                    break
                try:
                    self.client.upsert_heartbeat(
                        self.worker_id, self.engine.ready, job_id, self._host_info()
                    )
                except Exception as exc:
                    logger.warning("Heartbeat error on %s: %s", job_id, type(exc).__name__)
                try:
                    renewed, cancel_req = self.client.renew_job_lease(
                        job_id, self.worker_id, self.lease_seconds
                    )
                    if not renewed or cancel_req:
                        cancel_or_lost.set()
                        break
                except Exception as exc:
                    logger.warning("Lease renewal error on %s: %s", job_id, type(exc).__name__)

        lease_thread = threading.Thread(target=_lease_loop, name=f"pvs-lease-{job_id}", daemon=True)
        try:
            self.client.start_claimed_job(job_id, self.worker_id)
            try:
                self.client.upsert_heartbeat(
                    self.worker_id, self.engine.ready, job_id, self._host_info()
                )
            except Exception as exc:
                logger.warning("Initial job heartbeat error on %s: %s", job_id, type(exc).__name__)
            lease_thread.start()

            recording = self.client.get_recording(job["recording_id"])
            ref_transcript = (recording.get("reference_transcript") or "").strip()
            if not ref_transcript:
                raise ValueError("Reference transcript is empty; cannot synthesize.")
            ref_wav_path = self._prepare_reference_wav(recording, job)

            segments = self.client.get_job_segments(job_id)
            if not segments:
                raise ValueError("Job has no segments.")

            seg_dir = self.settings.data_dir / "cloud_cache" / "jobs" / job_id / "segments"
            seg_dir.mkdir(parents=True, exist_ok=True)
            language = job["language"]
            ref_language = recording.get("language") or language
            for seg in segments:
                validate_supported_tts_script(seg["text_chunk"], language)

            for seg in segments:
                renewed, cancel_req = self.client.renew_job_lease(job_id, self.worker_id, self.lease_seconds)
                if not renewed:
                    logger.warning("Lost lease on job %s; aborting worker execution.", job_id)
                    return "lease_lost"
                if cancel_req or self.stop_event.is_set():
                    if cancel_req:
                        self.client.mark_job_cancelled(job_id, self.worker_id)
                        logger.info("Job %s cancelled per user request.", job_id)
                        return "cancelled"
                    return "interrupted"

                seg_idx = int(seg["segment_index"])
                seg_wav = seg_dir / f"seg_{seg_idx:04d}.wav"
                if seg["status"] == "completed" and seg_wav.exists() and seg_wav.stat().st_size > 0:
                    continue

                self.client.update_segment_progress(job_id, self.worker_id, seg_idx, "running")
                t0 = time.perf_counter()
                try:
                    dur = self.engine.synthesize_segment(
                        ref_wav_path=ref_wav_path,
                        ref_transcript=ref_transcript,
                        gen_text=seg["text_chunk"],
                        language=language,
                        output_wav_path=seg_wav,
                        cancel_check=lambda: cancel_or_lost.is_set() or self.stop_event.is_set(),
                        ref_language=ref_language,
                    )
                    gen_s = round(time.perf_counter() - t0, 3)
                    self.client.update_segment_progress(
                        job_id,
                        self.worker_id,
                        seg_idx,
                        "completed",
                        duration_seconds=dur,
                        generation_time_seconds=gen_s,
                    )
                except JobCancelledError:
                    gen_s = round(time.perf_counter() - t0, 3)
                    self.client.update_segment_progress(
                        job_id,
                        self.worker_id,
                        seg_idx,
                        "cancelled",
                        generation_time_seconds=gen_s,
                    )
                    if not self.stop_event.is_set():
                        self.client.mark_job_cancelled(job_id, self.worker_id)
                        logger.info("Job %s cancelled mid-synthesis per user request.", job_id)
                        return "cancelled"
                    return "interrupted"
                except Exception as exc:
                    gen_s = round(time.perf_counter() - t0, 3)
                    err_msg = f"{type(exc).__name__}: {exc}"
                    logger.warning("Segment %d on %s failed: %s", seg_idx, job_id, err_msg)
                    self.client.update_segment_progress(
                        job_id,
                        self.worker_id,
                        seg_idx,
                        "failed",
                        generation_time_seconds=gen_s,
                        error_message=err_msg[:400],
                    )

            renewed, cancel_req = self.client.renew_job_lease(job_id, self.worker_id, self.lease_seconds)
            if not renewed:
                logger.warning("Lost lease on job %s before stitching; aborting.", job_id)
                return "lease_lost"
            if cancel_req or cancel_or_lost.is_set():
                self.client.mark_job_cancelled(job_id, self.worker_id)
                logger.info("Job %s cancelled before stitching/upload.", job_id)
                return "cancelled"

            # Re-fetch segments to verify all succeeded
            latest_segments = self.client.get_job_segments(job_id)
            failed_count = sum(1 for s in latest_segments if s["status"] != "completed")
            completed_count = sum(1 for s in latest_segments if s["status"] == "completed")
            if failed_count > 0:
                self.client.fail_cloud_job(
                    job_id,
                    self.worker_id,
                    f"{failed_count} of {len(latest_segments)} segments failed.",
                    partial=(completed_count > 0),
                )
                return "partial_failed" if completed_count > 0 else "failed"

            out_dir = self.settings.data_dir / "cloud_cache" / "jobs" / job_id / "outputs"
            wav_out = out_dir / f"{job_id}.wav"
            mp3_out = out_dir / f"{job_id}.mp3"
            srt_out = out_dir / f"{job_id}.srt"

            stitched = stitch_segments_and_export(
                segments=[(seg_dir / f"seg_{int(s['segment_index']):04d}.wav", s["text_chunk"]) for s in latest_segments],
                pause_ms=int(job.get("pause_ms") or 350),
                wav_out=wav_out,
                mp3_out=mp3_out,
                srt_out=srt_out,
            )

            # Upload artifacts to private bucket generated-outputs/<owner_id>/<job_id>/
            mp3_path = f"{owner_id}/{job_id}/{job_id}.mp3"
            srt_path = f"{owner_id}/{job_id}/{job_id}.srt"
            mp3_size = self.client.upload_storage_object(
                OUTPUT_STORAGE_BUCKET, mp3_path, stitched.mp3_path, "audio/mpeg", owner_id=owner_id
            )
            self.client.upload_storage_object(
                OUTPUT_STORAGE_BUCKET, srt_path, stitched.srt_path, "application/x-subrip", owner_id=owner_id
            )

            wav_size = stitched.wav_path.stat().st_size
            storage_wav_path: str | None = None
            if wav_size <= MAX_CLOUD_OBJECT_BYTES:
                wav_path = f"{owner_id}/{job_id}/{job_id}.wav"
                self.client.upload_storage_object(
                    OUTPUT_STORAGE_BUCKET, wav_path, stitched.wav_path, "audio/wav", owner_id=owner_id
                )
                storage_wav_path = wav_path
            else:
                logger.info(
                    "Job %s master WAV (%d bytes) exceeds 45 MB cloud cap; keeping WAV local and uploading MP3+SRT.",
                    job_id,
                    wav_size,
                )

            self.client.complete_cloud_job(
                {
                    "p_job_id": job_id,
                    "p_worker_id": self.worker_id,
                    "p_audio_id": new_id("aud"),
                    "p_storage_wav_path": storage_wav_path,
                    "p_storage_mp3_path": mp3_path,
                    "p_storage_srt_path": srt_path,
                    "p_wav_size_bytes": wav_size,
                    "p_mp3_size_bytes": mp3_size,
                    "p_duration_seconds": stitched.duration_seconds,
                    "p_sample_rate": stitched.sample_rate,
                    "p_channels": stitched.channels,
                    "p_format": stitched.format_name,
                    "p_rms_dbfs": stitched.rms_dbfs,
                    "p_peak_amplitude": stitched.peak_amplitude,
                }
            )
            logger.info("Job %s completed and verified in cloud storage.", job_id)
            return "completed"

        except Exception as exc:
            err_msg = f"{type(exc).__name__}: {exc}"
            logger.exception("Job %s failed: %s", job_id, err_msg)
            try:
                self.client.fail_cloud_job(job_id, self.worker_id, err_msg, partial=False)
            except Exception as fail_exc:
                logger.warning("Could not report failure for %s: %s", job_id, type(fail_exc).__name__)
            return "failed"
        finally:
            lease_stop.set()
            if lease_thread.is_alive():
                lease_thread.join(timeout=2.0)
            self.current_job_id = None
            try:
                self.client.upsert_heartbeat(self.worker_id, self.engine.ready, None, self._host_info())
            except Exception:
                pass

    def run_once(self) -> str | None:
        self.client.upsert_heartbeat(self.worker_id, self.engine.ready, None, self._host_info())
        job = self.client.claim_next_job(self.worker_id, self.lease_seconds)
        if not job:
            return None
        logger.info("Claimed job %s (attempt %s)", job["id"], job.get("attempt_count"))
        return self.process_job(job)

    def run_forever(self) -> None:
        logger.info("Cloud worker %s started (outbound HTTPS only)", self.worker_id)
        while not self.stop_event.is_set():
            try:
                result = self.run_once()
                if result is not None:
                    continue
            except Exception as exc:
                logger.warning("Poll cycle error: %s", type(exc).__name__)
            self.stop_event.wait(timeout=self.poll_interval_s)
        logger.info("Cloud worker %s stopped cleanly", self.worker_id)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Personal Voice Studio Mac Outbound Cloud Worker")
    parser.add_argument("--once", action="store_true", help="Claim and process at most one queued job then exit.")
    parser.add_argument("--poll-interval", type=float, default=10.0, help="Idle poll interval in seconds.")
    parser.add_argument("--lease-seconds", type=int, default=300, help="Job lease duration in seconds.")
    args = parser.parse_args(argv)

    settings = AppSettings()
    _configure_logging(settings)

    lock = SingleWorkerLock(settings.logs_dir / "cloud_worker.lock")
    if not lock.acquire():
        logger.error("Another cloud worker instance holds %s; exiting.", lock.lock_path)
        return 2

    client: SupabaseWorkerClient | None = None
    engine: VoiceEngineService | None = None
    worker_id = f"{platform.node()}-{os.getpid()}"
    try:
        secret = read_keychain_service_role_key()
        supabase_url = get_configured_supabase_url()
        client = SupabaseWorkerClient(CloudCredentials(supabase_url=supabase_url, service_role_key=secret))
        client.verify_connection()

        # Report initializing status before model loading begins
        init_stop = threading.Event()
        init_info = {"hostname": platform.node(), "pid": os.getpid(), "status": "initializing"}
        try:
            client.upsert_heartbeat(worker_id, False, None, init_info)
        except Exception as exc:
            logger.warning("Initial heartbeat failed: %s", type(exc).__name__)

        def _init_hb_loop() -> None:
            while not init_stop.wait(timeout=10.0):
                try:
                    client.upsert_heartbeat(worker_id, False, None, init_info)
                except Exception:
                    pass

        init_hb_thread = threading.Thread(target=_init_hb_loop, name="pvs-init-hb", daemon=True)
        init_hb_thread.start()
        engine = VoiceEngineService(settings)
        try:
            engine.initialize()
        finally:
            init_stop.set()
            init_hb_thread.join(timeout=2.0)

        if not engine.ready:
            if engine.status == "locked_by_other_worker":
                logger.warning("Cannot start cloud worker: %s", engine.error_message)
                return 3
            logger.error("Voice engine failed to initialize: %s", engine.error_message)
            try:
                client.upsert_heartbeat(
                    worker_id, False, None, {"hostname": platform.node(), "pid": os.getpid(), "status": "error"}
                )
            except Exception:
                pass
            return 1

        worker = CloudInferenceWorker(
            settings=settings,
            client=client,
            engine=engine,
            worker_id=worker_id,
            lease_seconds=args.lease_seconds,
            poll_interval_s=args.poll_interval,
        )

        def _handle_signal(signum, frame):
            logger.info("Received signal %s; initiating graceful shutdown...", signum)
            worker.stop_event.set()

        signal.signal(signal.SIGTERM, _handle_signal)
        signal.signal(signal.SIGINT, _handle_signal)

        if args.once:
            worker.run_once()
        else:
            worker.run_forever()
        return 0
    finally:
        if client is not None:
            try:
                client.upsert_heartbeat(
                    worker_id, False, None, {"hostname": platform.node(), "pid": os.getpid(), "status": "stopped"}
                )
            except Exception:
                pass
        if engine is not None:
            engine.close()
        if client is not None:
            client.close()
        lock.release()


if __name__ == "__main__":
    sys.exit(main())
