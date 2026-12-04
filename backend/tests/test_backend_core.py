"""Core backend tests runnable directly in existing .venv via unittest (no extra deps)."""

from __future__ import annotations

import os
import shutil
import tempfile
import unittest
from pathlib import Path

import numpy as np
import soundfile as sf

from backend.app.config import AppSettings
from backend.app.db.connection import Database, utc_now_iso
from backend.app.db.migrator import apply_migrations
from backend.app.services.audio_utils import (
    stitch_segments_and_export,
    validate_and_prepare_reference,
)
from backend.app.services.chunker import chunk_script_text
from backend.app.services.storage import (
    SecurityPathError,
    new_id,
    resolve_within_base,
    sanitize_filename,
    sha256_file,
    validate_audio_extension,
    validate_safe_id,
)
from backend.app.services.text_service import clean_script_text
from backend.app.services.voice_engine import VoiceEngineService
from backend.app.services.worker import GenerationWorker


class _MockEngine:
    ready = True
    status = "ready"
    error_message = None

    def __init__(self, fail_once_substring: str | None = None) -> None:
        self.fail_once_substring = fail_once_substring
        self._failed_already: set[str] = set()
        self.calls: list[dict] = []

    def synthesize_segment(self, ref_wav_path, ref_transcript, gen_text, language, output_wav_path) -> float:
        self.calls.append(
            {
                "ref_wav_path": str(ref_wav_path),
                "ref_transcript": ref_transcript,
                "gen_text": gen_text,
                "language": language,
                "output_wav_path": str(output_wav_path),
            }
        )
        if self.fail_once_substring and self.fail_once_substring in gen_text and gen_text not in self._failed_already:
            self._failed_already.add(gen_text)
            raise RuntimeError("Simulated transient synthesis failure")
        output_wav_path.parent.mkdir(parents=True, exist_ok=True)
        # Generate deterministic 0.5s sine tone at 24 kHz
        t = np.linspace(0, 0.5, 12000, endpoint=False, dtype=np.float32)
        wav = 0.25 * np.sin(2.0 * np.pi * 220.0 * t).astype(np.float32)
        sf.write(str(output_wav_path), wav, 24000, subtype="PCM_16")
        return 0.5


class TestBackendCore(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = Path(tempfile.mkdtemp(prefix="pvs_test_"))
        self.settings = AppSettings(data_dir=self.tmp_dir / "data", load_engine_on_startup=False)
        self.settings.ensure_directories()
        self.db = Database(self.settings.db_path)
        apply_migrations(self.db)

    def tearDown(self) -> None:
        shutil.rmtree(self.tmp_dir, ignore_errors=True)

    def test_01_migrations_repeatable_and_tables_exist(self) -> None:
        second_run = apply_migrations(self.db)
        self.assertEqual(second_run, [])
        with self.db.session(write=False) as conn:
            tables = {
                r["name"]
                for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table';").fetchall()
            }
        expected = {
            "schema_migrations",
            "voice_profiles",
            "voice_profile_recordings",
            "projects",
            "scripts",
            "generation_jobs",
            "generation_segments",
            "generated_audio",
            "app_settings",
        }
        self.assertTrue(expected.issubset(tables))

    def test_02_security_paths_and_extensions(self) -> None:
        with self.assertRaises(SecurityPathError):
            validate_safe_id("../etc/passwd", "profile_id")
        with self.assertRaises(SecurityPathError):
            resolve_within_base(self.settings.voice_profiles_dir, "../../secret.wav")
        with self.assertRaises(ValueError):
            validate_audio_extension("malicious.exe")
        self.assertEqual(sanitize_filename("../../evil name?.wav"), "evil_name_.wav")

    def test_03_chunking_telugu_english_mixed(self) -> None:
        # Reject out-of-range limits (<300 or >2000)
        with self.assertRaises(ValueError):
            chunk_script_text("Short valid sentence.", max_chars=299)
        with self.assertRaises(ValueError):
            chunk_script_text("Short valid sentence.", max_chars=2001)

        # Long-form English (~2,400 chars) tested at 300, 1000, and 2000
        para_en = (
            "Personal Voice Studio runs completely locally on CPU using frozen Stage 7F settings. "
            "Every paragraph and sentence is split cleanly without cutting words in half. "
        )
        long_en = "\n\n".join([para_en * 3 for _ in range(5)])
        self.assertGreater(len(long_en), 2200)

        for limit in (300, 1000, 2000):
            chunks_en = chunk_script_text(long_en, max_chars=limit)
            self.assertGreaterEqual(len(chunks_en), 2 if limit <= 2000 else 1)
            self.assertTrue(all(len(c) <= limit for c in chunks_en))

        # Default max_chars=2000 keeps complete long-form scripts unconstrained overall
        chunks_default = chunk_script_text(long_en + "\n\n" + long_en)
        self.assertGreaterEqual(len(chunks_default), 3)
        self.assertTrue(all(len(c) <= 2000 for c in chunks_default))

        # Telugu & mixed-script chunking at 300, 1000, and 2000
        te_sentence = (
            "నమస్కారం అందరికీ. ఇది Personal Voice Studio యొక్క Telugu testing chunking పరీక్ష. "
            "మరో వాక్యం ఇక్కడ ఉంది! చివరి వాక్యం. "
        )
        te_mixed = "\n\n".join([te_sentence * 4 for _ in range(3)])
        for limit in (300, 1000, 2000):
            chunks_te = chunk_script_text(te_mixed, max_chars=limit)
            self.assertTrue(all(len(c) <= limit for c in chunks_te))
            self.assertIn("Personal Voice Studio", " ".join(chunks_te))

        # Oversized single sentence (>300) splits gracefully on clause/word boundaries
        oversized_sentence = ("This is a very long continuous clause with many words, " * 8).strip() + "."
        chunks_over = chunk_script_text(oversized_sentence, max_chars=300)
        self.assertGreaterEqual(len(chunks_over), 2)
        self.assertTrue(all(len(c) <= 300 for c in chunks_over))
        self.assertIn("నమస్కారం", chunks_te[0])

    def test_04_text_cleanup_preserves_input(self) -> None:
        raw = "  “Hello”   world \n\n\n  Next line  "
        cleaned, _ = clean_script_text(raw, mode="natural_punctuation")
        self.assertEqual(cleaned, '"Hello" world\n\nNext line.')

    def test_05_audio_validation_and_stitching_srt(self) -> None:
        orig_wav = self.tmp_dir / "orig_48k_stereo.wav"
        t = np.linspace(0, 3.0, 48000 * 3, endpoint=False, dtype=np.float32)
        stereo = np.stack([0.2 * np.sin(2 * np.pi * 200 * t), 0.2 * np.sin(2 * np.pi * 200 * t)], axis=1)
        sf.write(str(orig_wav), stereo, 48000, subtype="PCM_16")

        proc_wav = self.tmp_dir / "proc_24k.wav"
        metrics = validate_and_prepare_reference(orig_wav, proc_wav)
        self.assertEqual(metrics.sample_rate, 24000)
        self.assertEqual(metrics.channels, 1)
        self.assertAlmostEqual(metrics.duration_seconds, 3.0, delta=0.05)

        seg0 = self.tmp_dir / "seg0.wav"
        seg1 = self.tmp_dir / "seg1.wav"
        mono_s = 0.2 * np.sin(2 * np.pi * 200 * np.linspace(0, 1.0, 24000, endpoint=False, dtype=np.float32))
        sf.write(str(seg0), mono_s, 24000, subtype="PCM_16")
        sf.write(str(seg1), mono_s, 24000, subtype="PCM_16")

        stitched = stitch_segments_and_export(
            segments=[(seg0, "First line."), (seg1, "Second line.")],
            pause_ms=500,
            wav_out=self.settings.generated_audio_dir / "j1.wav",
            mp3_out=self.settings.exports_dir / "j1.mp3",
            srt_out=self.settings.exports_dir / "j1.srt",
        )
        self.assertAlmostEqual(stitched.duration_seconds, 2.5, delta=0.02)
        self.assertTrue(stitched.mp3_path.exists() and stitched.mp3_path.stat().st_size > 1000)
        srt_text = stitched.srt_path.read_text(encoding="utf-8")
        self.assertIn("00:00:00,000 --> 00:00:01,000", srt_text)
        self.assertIn("00:00:01,500 --> 00:00:02,500", srt_text)

    def test_06_worker_retry_regen_and_crash_recovery(self) -> None:
        # Prepare valid ref wav and two profiles/projects/scripts/jobs in SQLite
        ref_wav = self.tmp_dir / "ref.wav"
        sf.write(str(ref_wav), np.zeros(24000 * 3, dtype=np.float32), 24000, subtype="PCM_16")
        now = utc_now_iso()
        with self.db.session(write=True) as conn:
            conn.execute(
                """
                INSERT INTO voice_profiles (
                    id, display_name, description, owner_label, consent_confirmed,
                    consent_confirmed_at, active_recording_id, supported_languages,
                    inference_config, status, created_at, updated_at
                ) VALUES ('vp_1', 'Owner', '', 'Krupakar', 1, ?, 'rec_1', '["en","te"]', '{}', 'active', ?, ?);
                """,
                (now, now, now),
            )
            conn.execute(
                """
                INSERT INTO voice_profile_recordings (
                    id, profile_id, original_filename, original_path, original_sha256,
                    processed_wav_path, processed_sha256, reference_transcript, language,
                    sample_rate, channels, duration_seconds, format, validation_status, is_active, created_at, updated_at
                ) VALUES ('rec_1', 'vp_1', 'ref.wav', ?, 'abc', ?, 'def', 'Hello world.', 'en', 24000, 1, 3.0, 'WAV/PCM_16', 'valid', 1, ?, ?);
                """,
                (str(ref_wav), str(ref_wav), now, now),
            )
            conn.execute(
                "INSERT INTO projects (id, name, description, default_profile_id, default_language, status, created_at, updated_at) VALUES ('prj_1', 'P1', '', 'vp_1', 'en', 'active', ?, ?);",
                (now, now),
            )
            conn.execute(
                "INSERT INTO scripts (id, project_id, title, language, original_text, edited_text, created_at, updated_at) VALUES ('scr_1', 'prj_1', 'S1', 'en', 'Part one. Part two fail.', 'Part one. Part two fail.', ?, ?);",
                (now, now),
            )
            conn.execute(
                """
                INSERT INTO generation_jobs (
                    id, project_id, script_id, profile_id, recording_id, language, text_source,
                    chunk_max_chars, pause_ms, status, total_segments, completed_segments, failed_segments,
                    cancel_requested, created_at, updated_at
                ) VALUES ('job_1', 'prj_1', 'scr_1', 'vp_1', 'rec_1', 'en', 'edited', 135, 250, 'running', 2, 0, 0, 0, ?, ?);
                """,
                (now, now),
            )
            conn.execute(
                "INSERT INTO generation_segments (id, job_id, segment_index, text_chunk, status, created_at, updated_at) VALUES ('seg_0', 'job_1', 0, 'Part one.', 'running', ?, ?);",
                (now, now),
            )
            conn.execute(
                "INSERT INTO generation_segments (id, job_id, segment_index, text_chunk, status, created_at, updated_at) VALUES ('seg_1', 'job_1', 1, 'Part two fail.', 'pending', ?, ?);",
                (now, now),
            )

        engine = _MockEngine(fail_once_substring="fail")
        worker = GenerationWorker(self.db, self.settings, engine)
        recovered = worker.recover_interrupted_jobs()
        self.assertEqual(recovered, ["job_1"])
        worker.process_job("job_1")

        with self.db.session(write=False) as conn:
            job = conn.execute("SELECT * FROM generation_jobs WHERE id = 'job_1';").fetchone()
            segs = conn.execute("SELECT * FROM generation_segments WHERE job_id = 'job_1' ORDER BY segment_index;").fetchall()
        self.assertEqual(job["status"], "partial_failed")
        self.assertEqual(segs[0]["status"], "completed")
        self.assertEqual(segs[1]["status"], "failed")
        self.assertEqual(len(engine.calls), 2)

        # Retry only failed segment; seg_0 must NOT be regenerated
        with self.db.session(write=True) as conn:
            conn.execute("UPDATE generation_segments SET status = 'pending' WHERE id = 'seg_1';")
            conn.execute("UPDATE generation_jobs SET status = 'queued', failed_segments = 0 WHERE id = 'job_1';")
        worker.process_job("job_1")

        with self.db.session(write=False) as conn:
            job = conn.execute("SELECT * FROM generation_jobs WHERE id = 'job_1';").fetchone()
            aud = conn.execute("SELECT * FROM generated_audio WHERE job_id = 'job_1';").fetchone()
        self.assertEqual(job["status"], "completed")
        self.assertIsNotNone(aud)
        self.assertEqual(len(engine.calls), 3)  # Only 1 extra call for seg_1!

    def test_07_engine_init_failure_reports_error(self) -> None:
        bad_settings = AppSettings(
            data_dir=self.tmp_dir / "data",
            ema_safetensors_path=self.tmp_dir / "missing.safetensors",
            load_engine_on_startup=True,
        )
        eng = VoiceEngineService(bad_settings)
        eng.initialize()
        self.assertFalse(eng.ready)
        self.assertEqual(eng.status, "error")
        self.assertIn("FileNotFoundError", eng.error_message or "")


if __name__ == "__main__":
    unittest.main()
