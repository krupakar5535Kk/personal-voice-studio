"""Isolated Stage 7F SPRING_F5 + Vocos CPU-only singleton engine wrapper."""

from __future__ import annotations

import logging
import os
import sys
import threading
import time
import types
from pathlib import Path
from typing import Callable

import numpy as np
import soundfile as sf

from backend.app.config import FROZEN_ENGINE_CONFIG, AppSettings
from backend.app.services.engine_lock import SharedEngineLock
from backend.app.services.text_service import normalize_reference_transcript, prepare_tts_segment_text


logger = logging.getLogger("pvs.engine")


class JobCancelledError(RuntimeError):
    """Raised when a cooperative cancellation check aborts synthesis safely."""


class VoiceEngineService:
    """Loads SPRING_F5 + Vocos once on CPU and executes thread-safe frozen inference."""

    def __init__(self, settings: AppSettings) -> None:
        self.settings = settings
        self.config = FROZEN_ENGINE_CONFIG
        self._infer_lock = threading.Lock()
        self._lifecycle_lock = threading.Lock()
        self._init_thread: threading.Thread | None = None
        self._closing: bool = False
        self._engine_lock = SharedEngineLock(settings.logs_dir / "pvs_engine.lock")
        self._ema_model = None
        self._vocoder = None
        self._utils_infer = None
        self._vocab_set: set[str] | None = None
        self.ready: bool = False
        self.status: str = "not_initialized"
        self.error_message: str | None = None
        self.load_duration_seconds: float | None = None

    def start_initialize_async(self) -> threading.Thread | None:
        """Start CPU model initialization in a retained background thread."""
        with self._lifecycle_lock:
            if self._closing or self.ready:
                return self._init_thread
            if self._init_thread is not None and self._init_thread.is_alive():
                return self._init_thread
            self.status = "initializing"
            thread = threading.Thread(target=self.initialize, name="pvs-engine-init", daemon=True)
            self._init_thread = thread
            thread.start()
            return thread

    def _apply_compatibility_shims(self) -> None:
        """
        Isolate the verified Stage 6/7F in-memory shims in one place:
        - f5_tts.model.trainer stub (avoids training-only wandb import)
        - matplotlib stub (unused save_spectrogram import in utils_infer)
        - torch.xpu shim (missing on PyTorch 2.2.2, referenced at utils_infer.py:42)
        """
        spring_path = str(self.settings.spring_f5_dir)
        if spring_path not in sys.path:
            sys.path.insert(0, spring_path)

        if "f5_tts.model.trainer" not in sys.modules:
            trainer_stub = types.ModuleType("f5_tts.model.trainer")
            trainer_stub.Trainer = object
            sys.modules["f5_tts.model.trainer"] = trainer_stub

        if "matplotlib" not in sys.modules:
            mpl_stub = types.ModuleType("matplotlib")
            mpl_stub.use = lambda *args, **kwargs: None
            sys.modules["matplotlib"] = mpl_stub
            sys.modules["matplotlib.pylab"] = types.ModuleType("matplotlib.pylab")

        import torch

        if not hasattr(torch, "xpu"):
            torch.xpu = types.SimpleNamespace(
                is_available=lambda: False,
                _is_in_bad_fork=lambda: False,
                manual_seed=lambda *args, **kwargs: None,
                manual_seed_all=lambda *args, **kwargs: None,
            )

    def initialize(self) -> None:
        """Load CFM/DiT EMA weights and local Vocos once onto CPU."""
        with self._lifecycle_lock:
            if self._closing or self.ready:
                return
            if not self._engine_lock.acquire():
                self.ready = False
                self.status = "locked_by_other_worker"
                self.error_message = (
                    "Shared inference engine lock (pvs_engine.lock) is held by another worker; "
                    "refusing duplicate model load on 16 GB RAM."
                )
                logger.warning("%s", self.error_message)
                return
            self.status = "initializing"
            self.error_message = None

        t0 = time.perf_counter()

        try:
            for required in (
                self.settings.ema_safetensors_path,
                self.settings.vocab_path,
                self.settings.vocos_dir / "config.yaml",
                self.settings.vocos_dir / "pytorch_model.bin",
            ):
                if not required.exists():
                    raise FileNotFoundError(f"Required frozen model asset missing: {required}")

            self._apply_compatibility_shims()

            import torch

            if self.config.device == "cpu":
                torch.set_num_threads(min(6, os.cpu_count() or 6))

            from f5_tts.infer import utils_infer
            from f5_tts.model.backbones.dit import DiT

            # Hard safeguard: forbid automatic Whisper model download/transcription
            def _forbid_transcribe(*args, **kwargs):
                raise RuntimeError("Automatic Whisper transcription is strictly disabled.")

            utils_infer.transcribe = _forbid_transcribe

            self._ema_model = utils_infer.load_model(
                DiT,
                dict(dim=1024, depth=22, heads=16, ff_mult=2, text_dim=512, conv_layers=4, text_mask_padding=True),
                str(self.settings.ema_safetensors_path),
                mel_spec_type=self.config.mel_spec_type,
                vocab_file=str(self.settings.vocab_path),
                ode_method=self.config.ode_method,
                use_ema=self.config.use_ema,
                device=self.config.device,
            )
            self._ema_model.eval()

            self._vocoder = utils_infer.load_vocoder(
                vocoder_name=self.config.vocoder_name,
                is_local=True,
                local_path=str(self.settings.vocos_dir),
                device=self.config.device,
            )
            with self.settings.vocab_path.open("r", encoding="utf-8") as vf:
                self._vocab_set = {line[:-1] for line in vf}
            self._utils_infer = utils_infer
            self.load_duration_seconds = round(time.perf_counter() - t0, 3)
            with self._lifecycle_lock:
                if self._closing:
                    self.ready = False
                    self.status = "not_initialized"
                    self._engine_lock.release()
                    return
                self.ready = True
                self.status = "ready"
            import torch

            logger.info(
                "Voice engine initialized on CPU in %.3fs (nfe_step=%d, torch_threads=%d)",
                self.load_duration_seconds,
                self.config.nfe_step,
                torch.get_num_threads(),
            )
        except Exception as exc:
            self.ready = False
            self.status = "error"
            self.error_message = f"{type(exc).__name__}: {exc}"
            self._engine_lock.release()
            logger.exception("Voice engine initialization failed")

    def close(self, timeout_s: float = 120.0) -> bool:
        """
        Coordinate shutdown with active initialization and synthesis.
        Never releases pvs_engine.lock while initialization or synthesis is still active.
        """
        with self._lifecycle_lock:
            self._closing = True
            init_thread = self._init_thread

        if init_thread is not None and init_thread.is_alive() and threading.current_thread() is not init_thread:
            init_thread.join(timeout=timeout_s)
            if init_thread.is_alive():
                logger.warning(
                    "Engine initialization still active after %.1fs shutdown timeout; "
                    "keeping pvs_engine.lock held until process exit.",
                    timeout_s,
                )
                return False

        acquired_infer = self._infer_lock.acquire(timeout=timeout_s)
        if not acquired_infer:
            logger.warning(
                "Engine synthesis still active after %.1fs shutdown timeout; "
                "keeping pvs_engine.lock held until process exit.",
                timeout_s,
            )
            return False

        try:
            with self._lifecycle_lock:
                self.ready = False
                self.status = "not_initialized"
            self._engine_lock.release()
            return True
        finally:
            self._infer_lock.release()

    def synthesize_segment(
        self,
        ref_wav_path: Path,
        ref_transcript: str,
        gen_text: str,
        language: str,
        output_wav_path: Path,
        cancel_check: Callable[[], bool] | None = None,
        ref_language: str | None = None,
    ) -> float:
        """Synthesize one text chunk to a 24 kHz mono PCM16 WAV using frozen/approved settings."""
        if language not in self.config.supported_languages:
            raise ValueError(f"Unsupported language '{language}'. Supported: {self.config.supported_languages}")
        if not ref_transcript or not ref_transcript.strip():
            raise ValueError("Reference transcript is required and cannot be empty.")
        if not ref_wav_path.exists():
            raise FileNotFoundError(f"Reference WAV missing: {ref_wav_path}")

        prepared_gen_text = prepare_tts_segment_text(gen_text, language, vocab=self._vocab_set)
        prepared_ref_text = normalize_reference_transcript(
            ref_transcript,
            ref_language or language,
            vocab=self._vocab_set,
        )
        ref_info = sf.info(str(ref_wav_path))
        eff_ref_dur = min(float(ref_info.duration), 12.0)
        chars_per_sec = (len(prepared_ref_text) / eff_ref_dur) if eff_ref_dur > 0 else 0.0
        if ref_info.duration > 12.5:
            logger.warning(
                "Reference audio %s is %.2fs (>12s); SPRING_F5 clips audio at ~12s while using the full transcript.",
                ref_wav_path.name,
                ref_info.duration,
            )
        if eff_ref_dur > 0 and chars_per_sec < 6.0:
            logger.warning(
                "Reference transcript for %s is sparse (%.1f chars/s over %.2fs clipped ref); check alignment.",
                ref_wav_path.name,
                chars_per_sec,
                eff_ref_dur,
            )
        logger.info(
            "Synthesizing segment (lang=%s, ref_lang=%s, ref_dur=%.2fs, ref_chars=%d, gen_chars=%d, nfe=%d): %r",
            language,
            ref_language or language,
            ref_info.duration,
            len(prepared_ref_text),
            len(prepared_gen_text),
            self.config.nfe_step,
            prepared_gen_text[:80],
        )

        output_wav_path.parent.mkdir(parents=True, exist_ok=True)
        tmp_wav = output_wav_path.with_suffix(".tmp.wav")

        with self._infer_lock:
            with self._lifecycle_lock:
                if (
                    self._closing
                    or not self.ready
                    or self._ema_model is None
                    or self._vocoder is None
                    or self._utils_infer is None
                ):
                    raise RuntimeError(
                        self.error_message or "Voice engine is shutting down or not initialized."
                    )

            if cancel_check is not None and cancel_check():
                raise JobCancelledError("Job cancelled before synthesis started.")

            hook_handle = None
            transformer = getattr(self._ema_model, "transformer", None)
            if cancel_check is not None and transformer is not None and hasattr(transformer, "register_forward_pre_hook"):
                def _cancel_pre_hook(_mod, _inputs):
                    if cancel_check():
                        raise JobCancelledError("Job cancelled during ODE synthesis.")

                hook_handle = transformer.register_forward_pre_hook(_cancel_pre_hook)

            try:
                ref_a, ref_t = self._utils_infer.preprocess_ref_audio_text(
                    str(ref_wav_path),
                    prepared_ref_text,
                )
                wav, sr, _ = self._utils_infer.infer_process(
                    ref_a,
                    ref_t,
                    prepared_gen_text,
                    self._ema_model,
                    self._vocoder,
                    mel_spec_type=self.config.mel_spec_type,
                    nfe_step=self.config.nfe_step,
                    cfg_strength=self.config.cfg_strength,
                    sway_sampling_coef=self.config.sway_sampling_coef,
                    speed=self.config.speed,
                    device=self.config.device,
                    lang=language,
                )
            finally:
                if hook_handle is not None:
                    hook_handle.remove()
            if sr != self.config.sample_rate:
                raise RuntimeError(f"Unexpected output sample rate {sr} (expected {self.config.sample_rate}).")

            # Conservative peak protection without altering normal dynamic range
            arr = np.asarray(wav, dtype=np.float32)
            peak = float(np.max(np.abs(arr))) if len(arr) else 0.0
            if peak > 0.95:
                arr = arr * (0.95 / peak)

            sf.write(str(tmp_wav), arr, self.config.sample_rate, subtype=self.config.subtype)
            tmp_wav.replace(output_wav_path)

        info = sf.info(str(output_wav_path))
        return float(info.duration)
