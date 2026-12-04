"""Full FastAPI TestClient end-to-end tests covering all Stage 8 API requirements."""

from __future__ import annotations

import time
from pathlib import Path

import numpy as np
import soundfile as sf
from fastapi.testclient import TestClient

from backend.app.config import AppSettings
from backend.app.main import create_app


class _FakeEngine:
    ready = True
    status = "ready"
    error_message = None
    load_duration_seconds = 0.01

    def __init__(self) -> None:
        self.calls: list[dict] = []
        self.fail_keyword: str | None = "TRIGGER_FAIL"
        self.failed_once = False

    def synthesize_segment(
        self,
        ref_wav_path: Path,
        ref_transcript: str,
        gen_text: str,
        language: str,
        output_wav_path: Path,
    ) -> float:
        self.calls.append(
            {
                "ref_wav_path": str(ref_wav_path),
                "ref_transcript": ref_transcript,
                "gen_text": gen_text,
                "language": language,
            }
        )
        if self.fail_keyword and self.fail_keyword in gen_text and not self.failed_once:
            self.failed_once = True
            raise RuntimeError("Simulated segment error")
        output_wav_path.parent.mkdir(parents=True, exist_ok=True)
        t = np.linspace(0, 0.4, 9600, endpoint=False, dtype=np.float32)
        wav = 0.2 * np.sin(2 * np.pi * 240 * t).astype(np.float32)
        sf.write(str(output_wav_path), wav, 24000, subtype="PCM_16")
        return 0.4


class _UnreadyEngine:
    ready = False
    status = "error"
    error_message = "Simulated missing checkpoint"
    load_duration_seconds = None


def _make_wav_bytes(tmp_path: Path, name: str, sr: int = 44100, dur_s: float = 3.0) -> bytes:
    p = tmp_path / name
    t = np.linspace(0, dur_s, int(sr * dur_s), endpoint=False, dtype=np.float32)
    wav = 0.2 * np.sin(2 * np.pi * 180 * t).astype(np.float32)
    sf.write(str(p), wav, sr, subtype="PCM_16")
    return p.read_bytes()


def test_full_api_workflow_and_isolation(tmp_path: Path) -> None:
    settings = AppSettings(data_dir=tmp_path / "data", load_engine_on_startup=False)
    fake_engine = _FakeEngine()
    app = create_app(settings=settings, engine_override=fake_engine)

    with TestClient(app) as client:
        # 1. Health, Engine & Languages
        h = client.get("/api/v1/health")
        assert h.status_code == 200 and h.json()["engine_ready"] is True
        eng = client.get("/api/v1/engine")
        assert eng.status_code == 200 and eng.json()["frozen_config"]["cfg_strength"] == 2.0
        assert len(client.get("/api/v1/languages").json()["languages"]) == 2

        # 2. Consent validation
        bad_prof = client.post(
            "/api/v1/profiles",
            json={"display_name": "Unauthorized", "owner_label": "Unknown", "consent_confirmed": False},
        )
        assert bad_prof.status_code == 422

        # 3. Multi-profile CRUD & non-destructive recording updates
        vp1 = client.post(
            "/api/v1/profiles",
            json={"display_name": "Krupakar Voice", "owner_label": "Krupakar", "consent_confirmed": True},
        ).json()
        vp2 = client.post(
            "/api/v1/profiles",
            json={"display_name": "Brother Voice", "owner_label": "Brother", "consent_confirmed": True},
        ).json()
        assert client.patch(
            f"/api/v1/profiles/{vp1['id']}", json={"description": "Primary owner voice"}
        ).json()["description"] == "Primary owner voice"
        assert len(client.get("/api/v1/profiles").json()) == 2

        wav_1a = _make_wav_bytes(tmp_path, "vp1_a.wav", dur_s=3.0)
        wav_1b = _make_wav_bytes(tmp_path, "vp1_b.wav", dur_s=3.1)
        wav_2 = _make_wav_bytes(tmp_path, "vp2.wav", dur_s=3.2)

        r1a = client.post(
            f"/api/v1/profiles/{vp1['id']}/recordings",
            data={"language": "en", "reference_transcript": "First upload."},
            files={"file": ("vp1_a.wav", wav_1a, "audio/wav")},
        )
        assert r1a.status_code == 201
        r1b = client.post(
            f"/api/v1/profiles/{vp1['id']}/recordings",
            data={"language": "en", "reference_transcript": "Profile one updated words."},
            files={"file": ("vp1_b.wav", wav_1b, "audio/wav")},
        )
        assert r1b.status_code == 201
        # Both originals preserved without overwriting
        assert len(r1b.json()["recordings"]) == 2
        assert sum(1 for r in r1b.json()["recordings"] if r["is_active"]) == 1

        # Historical recording reactivation switches back cleanly without re-upload
        rec_1a_id = r1a.json()["active_recording_id"]
        rec_1b_id = r1b.json()["active_recording_id"]
        assert rec_1a_id != rec_1b_id
        reactivated = client.post(f"/api/v1/profiles/{vp1['id']}/recordings/{rec_1a_id}/activate")
        assert reactivated.status_code == 200
        assert reactivated.json()["active_recording_id"] == rec_1a_id
        assert sum(1 for r in reactivated.json()["recordings"] if r["is_active"]) == 1
        # Switch back to rec_1b so remaining assertions keep rec_1b active
        reactivated_b = client.post(f"/api/v1/profiles/{vp1['id']}/recordings/{rec_1b_id}/activate")
        assert reactivated_b.status_code == 200
        assert reactivated_b.json()["active_recording_id"] == rec_1b_id
        assert (
            client.post(f"/api/v1/profiles/{vp1['id']}/recordings/rec_missing/activate").status_code == 404
        )

        # Update transcript explicitly
        t_upd = client.put(
            f"/api/v1/profiles/{vp1['id']}/transcript",
            json={"reference_transcript": "Profile one exact words."},
        )
        assert t_upd.status_code == 200

        r2 = client.post(
            f"/api/v1/profiles/{vp2['id']}/recordings",
            data={"language": "te", "reference_transcript": "ప్రొఫైల్ రెండు తెలుగు వాక్యం."},
            files={"file": ("vp2.wav", wav_2, "audio/wav")},
        )
        assert r2.status_code == 201

        assert client.get(f"/api/v1/profiles/{vp1['id']}/validate").json()["ready_for_generation"] is True
        assert client.get(f"/api/v1/profiles/{vp2['id']}/validate").json()["ready_for_generation"] is True

        # Reject invalid extension & path traversal
        bad_up = client.post(
            f"/api/v1/profiles/{vp1['id']}/recordings",
            data={"language": "en", "reference_transcript": "Bad"},
            files={"file": ("bad.txt", b"not audio", "text/plain")},
        )
        assert bad_up.status_code == 400
        assert client.get("/api/v1/profiles/..%2Fetc").status_code in (400, 404)

        # 4. Project & Script CRUD preserving original_text vs edited_text
        prj = client.post(
            "/api/v1/projects",
            json={"name": "Narration Demo", "default_profile_id": vp1["id"], "default_language": "en"},
        ).json()
        assert client.patch(f"/api/v1/projects/{prj['id']}", json={"description": "Updated desc"}).status_code == 200

        scr = client.post(
            "/api/v1/scripts",
            json={
                "project_id": prj["id"],
                "title": "Episode 1",
                "language": "mixed",
                "original_text": (
                    "Welcome to Personal Voice Studio.   "
                    + ("This first paragraph builds enough length for clean multi-section chunking. " * 5)
                    + "TRIGGER_FAIL segment here."
                ),
            },
        ).json()
        assert scr["original_text"] == scr["edited_text"]

        # Optional local cleanup preview & apply without mutating original_text
        cl_prev = client.post(
            f"/api/v1/scripts/{scr['id']}/cleanup",
            json={"mode": "cleanup", "source": "original", "apply_to_edited": True},
        )
        assert cl_prev.status_code == 200 and cl_prev.json()["applied"] is True
        scr_after = client.get(f"/api/v1/scripts/{scr['id']}").json()
        assert "   " in scr_after["original_text"]
        assert "   " not in scr_after["edited_text"]

        # Reject out-of-range chunk_max_chars (<300 or >2000)
        assert (
            client.post(
                "/api/v1/jobs",
                json={
                    "project_id": prj["id"],
                    "script_id": scr["id"],
                    "profile_id": vp1["id"],
                    "language": "en",
                    "chunk_max_chars": 299,
                },
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/v1/jobs",
                json={
                    "project_id": prj["id"],
                    "script_id": scr["id"],
                    "profile_id": vp1["id"],
                    "language": "en",
                    "chunk_max_chars": 2001,
                },
            ).status_code
            == 422
        )

        # 5. Job 1 (Profile 1, English) -> partial_failed -> retry -> completed -> regenerate
        job = client.post(
            "/api/v1/jobs",
            json={
                "project_id": prj["id"],
                "script_id": scr["id"],
                "profile_id": vp1["id"],
                "language": "en",
                "chunk_max_chars": 300,
                "pause_ms": 200,
            },
        ).json()
        job_id = job["id"]

        for _ in range(40):
            status_payload = client.get(f"/api/v1/jobs/{job_id}").json()
            if status_payload["status"] in ("partial_failed", "completed", "failed"):
                break
            time.sleep(0.05)

        assert status_payload["status"] == "partial_failed"
        assert status_payload["completed_segments"] == 1
        assert status_payload["failed_segments"] == 1
        assert all(c["ref_transcript"] == "Profile one exact words." for c in fake_engine.calls)

        # Retry failed section
        client.post(f"/api/v1/jobs/{job_id}/retry-failed")
        for _ in range(40):
            status_payload = client.get(f"/api/v1/jobs/{job_id}").json()
            if status_payload["status"] == "completed":
                break
            time.sleep(0.05)

        assert status_payload["status"] == "completed"
        assert status_payload["generated_audio"] is not None
        assert client.get(f"/api/v1/jobs/{job_id}/progress").json()["progress_percent"] == 100.0
        assert len(client.get(f"/api/v1/jobs/{job_id}/segments").json()) == 2

        # Verify section preview + WAV/MP3/SRT downloads
        assert client.get(f"/api/v1/audio/jobs/{job_id}/segments/0").status_code == 200
        wav_resp = client.get(f"/api/v1/audio/jobs/{job_id}/wav")
        mp3_resp = client.get(f"/api/v1/audio/jobs/{job_id}/mp3")
        srt_resp = client.get(f"/api/v1/audio/jobs/{job_id}/srt")
        assert wav_resp.status_code == 200 and wav_resp.headers["content-type"].startswith("audio/wav")
        assert mp3_resp.status_code == 200 and mp3_resp.headers["content-type"].startswith("audio/mpeg")
        assert srt_resp.status_code == 200 and "-->" in srt_resp.text

        # Regenerate single segment 0
        calls_before = len(fake_engine.calls)
        client.post(f"/api/v1/jobs/{job_id}/segments/0/regenerate")
        for _ in range(40):
            status_payload = client.get(f"/api/v1/jobs/{job_id}").json()
            if status_payload["status"] == "completed" and len(fake_engine.calls) > calls_before:
                break
            time.sleep(0.05)
        assert len(fake_engine.calls) == calls_before + 1

        # 6. Job 2 (Profile 2, Telugu) verifying strict profile isolation across profiles
        scr_te = client.post(
            "/api/v1/scripts",
            json={
                "project_id": prj["id"],
                "title": "Telugu Mixed",
                "language": "mixed",
                "original_text": "ఇది Personal Voice Studio తెలుగు పరీక్ష.",
            },
        ).json()
        calls_before_te = len(fake_engine.calls)
        job_te = client.post(
            "/api/v1/jobs",
            json={
                "project_id": prj["id"],
                "script_id": scr_te["id"],
                "profile_id": vp2["id"],
                "language": "te",
            },
        ).json()
        for _ in range(40):
            st_te = client.get(f"/api/v1/jobs/{job_te['id']}").json()
            if st_te["status"] == "completed":
                break
            time.sleep(0.05)
        assert st_te["status"] == "completed"
        assert st_te["chunk_max_chars"] == 2000
        te_call = fake_engine.calls[calls_before_te]
        assert te_call["language"] == "te"
        assert te_call["ref_transcript"] == "ప్రొఫైల్ రెండు తెలుగు వాక్యం."
        assert vp2["id"] in te_call["ref_wav_path"]

        # 7. Archive profile & delete unused script
        scr_del = client.post(
            "/api/v1/scripts",
            json={"project_id": prj["id"], "title": "Temp", "language": "en", "original_text": "Temp."},
        ).json()
        assert client.delete(f"/api/v1/scripts/{scr_del['id']}").status_code == 204
        assert client.post(f"/api/v1/profiles/{vp2['id']}/archive").json()["status"] == "archived"
        assert client.post(f"/api/v1/projects/{prj['id']}/archive").json()["status"] == "archived"


def test_engine_unready_returns_503_and_job_cancel(tmp_path: Path) -> None:
    settings = AppSettings(data_dir=tmp_path / "data", load_engine_on_startup=False)
    app = create_app(settings=settings, engine_override=_UnreadyEngine())
    with TestClient(app) as client:
        h = client.get("/api/v1/health").json()
        assert h["status"] == "ok" and h["engine_ready"] is False
        e = client.get("/api/v1/engine").json()
        assert e["ready"] is False and "missing checkpoint" in e["error_message"]

        vp = client.post(
            "/api/v1/profiles",
            json={"display_name": "P", "owner_label": "Owner", "consent_confirmed": True},
        ).json()
        prj = client.post("/api/v1/projects", json={"name": "Proj"}).json()
        scr = client.post(
            "/api/v1/scripts",
            json={"project_id": prj["id"], "title": "S", "language": "en", "original_text": "Hi."},
        ).json()
        resp = client.post(
            "/api/v1/jobs",
            json={"project_id": prj["id"], "script_id": scr["id"], "profile_id": vp["id"], "language": "en"},
        )
        assert resp.status_code == 503


class _SlowEngine(_FakeEngine):
    def synthesize_segment(self, ref_wav_path, ref_transcript, gen_text, language, output_wav_path) -> float:
        time.sleep(0.25)
        return super().synthesize_segment(ref_wav_path, ref_transcript, gen_text, language, output_wav_path)


def test_job_cancellation_stops_remaining_segments(tmp_path: Path) -> None:
    settings = AppSettings(data_dir=tmp_path / "data", load_engine_on_startup=False)
    slow_engine = _SlowEngine()
    slow_engine.fail_keyword = None
    app = create_app(settings=settings, engine_override=slow_engine)
    with TestClient(app) as client:
        vp = client.post(
            "/api/v1/profiles",
            json={"display_name": "P", "owner_label": "Owner", "consent_confirmed": True},
        ).json()
        wav_b = _make_wav_bytes(tmp_path, "slow.wav", dur_s=3.0)
        client.post(
            f"/api/v1/profiles/{vp['id']}/recordings",
            data={"language": "en", "reference_transcript": "Slow test ref."},
            files={"file": ("slow.wav", wav_b, "audio/wav")},
        )
        prj = client.post("/api/v1/projects", json={"name": "CancelProj"}).json()
        scr = client.post(
            "/api/v1/scripts",
            json={
                "project_id": prj["id"],
                "title": "CancelScript",
                "language": "en",
                "original_text": (
                    ("Segment zero runs first with enough characters to fill section zero cleanly. " * 4)
                    + "\n\n"
                    + ("Segment one should cancel cleanly before running. " * 4)
                ),
            },
        ).json()
        job = client.post(
            "/api/v1/jobs",
            json={
                "project_id": prj["id"],
                "script_id": scr["id"],
                "profile_id": vp["id"],
                "language": "en",
                "chunk_max_chars": 300,
            },
        ).json()
        c_resp = client.post(f"/api/v1/jobs/{job['id']}/cancel")
        assert c_resp.status_code == 200
        for _ in range(40):
            st = client.get(f"/api/v1/jobs/{job['id']}").json()
            if st["status"] == "cancelled":
                break
            time.sleep(0.05)
        assert st["status"] == "cancelled"
        assert st["completed_segments"] < st["total_segments"]
