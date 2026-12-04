"""Application configuration and frozen Stage 7F engine constants."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


WORKSPACE_ROOT = Path(__file__).resolve().parents[2]


@dataclass(frozen=True)
class FrozenEngineConfig:
    """Immutable Stage 7F SPRING_F5 + Vocos baseline configuration."""

    model_name: str = "SPRING_F5"
    model_repo_id: str = "SPRINGLab/SPRING_F5"
    model_revision: str = "7c9a18e697184658a34b2e30be81cdac33349067"
    source_commit: str = "c5efea95143503e8571b739a95972c65740e7946"
    vocoder_name: str = "vocos"
    vocoder_repo_id: str = "charactr/vocos-mel-24khz"
    vocoder_revision: str = "0feb3fdd929bcd6649e0e7c5a688cf7dd012ef21"
    device: str = "cpu"
    cfg_strength: float = 2.0
    nfe_step: int = 32
    sway_sampling_coef: float = -1.0
    speed: float = 1.0
    ode_method: str = "euler"
    use_ema: bool = True
    mel_spec_type: str = "vocos"
    sample_rate: int = 24000
    channels: int = 1
    subtype: str = "PCM_16"
    supported_languages: tuple[str, ...] = ("en", "te")


@dataclass
class AppSettings:
    """Filesystem and runtime settings for Personal Voice Studio backend."""

    workspace_root: Path = WORKSPACE_ROOT
    spring_f5_dir: Path = WORKSPACE_ROOT / "src" / "SPRING_F5"
    ema_safetensors_path: Path = WORKSPACE_ROOT / "src" / "SPRING_F5" / "checkpoints" / "model_170000_ema.safetensors"
    vocab_path: Path = WORKSPACE_ROOT / "src" / "SPRING_F5" / "checkpoints" / "vocab.txt"
    vocos_dir: Path = WORKSPACE_ROOT / "src" / "SPRING_F5" / "checkpoints" / "vocos-mel-24khz"
    data_dir: Path = Path(os.environ.get("PVS_DATA_DIR", str(WORKSPACE_ROOT / "data"))).resolve()
    load_engine_on_startup: bool = os.environ.get("PVS_LOAD_ENGINE", "1") == "1"
    max_upload_bytes: int = 100 * 1024 * 1024  # 100 MB
    min_ref_duration_s: float = 2.0
    max_ref_duration_s: float = 120.0
    default_chunk_max_chars: int = 2000
    default_pause_ms: int = 350
    host: str = "127.0.0.1"
    port: int = 8000

    @property
    def db_path(self) -> Path:
        return self.data_dir / "database" / "studio.db"

    @property
    def voice_profiles_dir(self) -> Path:
        return self.data_dir / "voice_profiles"

    @property
    def projects_dir(self) -> Path:
        return self.data_dir / "projects"

    @property
    def generation_jobs_dir(self) -> Path:
        return self.data_dir / "generation_jobs"

    @property
    def generated_audio_dir(self) -> Path:
        return self.data_dir / "generated_audio"

    @property
    def exports_dir(self) -> Path:
        return self.data_dir / "exports"

    @property
    def logs_dir(self) -> Path:
        return self.data_dir / "logs"

    def ensure_directories(self) -> None:
        for path in (
            self.data_dir,
            self.db_path.parent,
            self.voice_profiles_dir,
            self.projects_dir,
            self.generation_jobs_dir,
            self.generated_audio_dir,
            self.exports_dir,
            self.logs_dir,
        ):
            path.mkdir(parents=True, exist_ok=True)


FROZEN_ENGINE_CONFIG = FrozenEngineConfig()
