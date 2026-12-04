"""Audio validation, 24 kHz mono conversion, stitching, MP3 export, and SRT generation."""

from __future__ import annotations

import json
import subprocess
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import soundfile as sf


TARGET_SAMPLE_RATE = 24000
TARGET_CHANNELS = 1
TARGET_SUBTYPE = "PCM_16"


@dataclass
class ReferenceAudioMetrics:
    sample_rate: int
    channels: int
    duration_seconds: float
    format_name: str
    clipped_samples: int
    rms_dbfs: float
    peak_amplitude: float
    notes: str


@dataclass
class StitchedAudioResult:
    wav_path: Path
    mp3_path: Path
    srt_path: Path
    duration_seconds: float
    sample_rate: int
    channels: int
    format_name: str
    rms_dbfs: float
    peak_amplitude: float


def probe_audio_file(path: Path) -> dict:
    """Inspect an audio/container file via ffprobe and return parsed JSON metadata."""
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-select_streams",
        "a:0",
        "-show_format",
        "-show_streams",
        "-of",
        "json",
        str(path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise ValueError(f"Invalid or unreadable audio file: {proc.stderr.strip()}")
    payload = json.loads(proc.stdout or "{}")
    streams = payload.get("streams") or []
    if not streams:
        raise ValueError("Uploaded file does not contain an audio stream.")
    return payload


def convert_to_24k_mono_wav(source_path: Path, dest_wav_path: Path) -> None:
    """Convert any supported input audio file to 24 kHz mono PCM16 WAV without destructive filtering."""
    dest_wav_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = dest_wav_path.with_suffix(".tmp.wav")
    cmd = [
        "ffmpeg",
        "-y",
        "-v",
        "error",
        "-i",
        str(source_path),
        "-vn",
        "-ac",
        str(TARGET_CHANNELS),
        "-ar",
        str(TARGET_SAMPLE_RATE),
        "-c:a",
        "pcm_s16le",
        str(tmp_path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0 or not tmp_path.exists():
        if tmp_path.exists():
            tmp_path.unlink()
        raise ValueError(f"Audio conversion failed: {proc.stderr.strip()}")
    tmp_path.replace(dest_wav_path)


def validate_and_prepare_reference(
    original_path: Path,
    processed_wav_path: Path,
    min_duration_s: float = 2.0,
    max_duration_s: float = 120.0,
) -> ReferenceAudioMetrics:
    """Validate an uploaded original file and produce a non-destructive 24 kHz mono working WAV."""
    probe = probe_audio_file(original_path)
    fmt = probe.get("format", {})
    orig_dur = float(fmt.get("duration") or 0.0)
    if orig_dur < min_duration_s or orig_dur > max_duration_s:
        raise ValueError(
            f"Reference audio duration {orig_dur:.2f}s is outside allowed range [{min_duration_s:.1f}s, {max_duration_s:.1f}s]."
        )

    convert_to_24k_mono_wav(original_path, processed_wav_path)

    info = sf.info(str(processed_wav_path))
    data_f32, _ = sf.read(str(processed_wav_path), dtype="float32")
    data_i16, _ = sf.read(str(processed_wav_path), dtype="int16")

    if info.duration < min_duration_s:
        raise ValueError(f"Converted reference WAV duration {info.duration:.2f}s is below {min_duration_s:.1f}s.")

    rms = float(np.sqrt(np.mean(data_f32 ** 2)))
    rms_dbfs = float(20.0 * np.log10(rms + 1e-12))
    peak = float(np.max(np.abs(data_f32))) if len(data_f32) else 0.0
    clipped = int(np.sum(np.abs(data_i16) >= 32767))

    notes_list: list[str] = []
    if info.duration > 12.0:
        notes_list.append(
            f"Recording is {info.duration:.2f}s; SPRING_F5 clips conditioning references >12s during inference."
        )
    if clipped > 0:
        notes_list.append(f"Detected {clipped} full-scale samples.")
    if rms_dbfs < -35.0:
        notes_list.append(f"Low input RMS ({rms_dbfs:.1f} dBFS).")
    notes = " ".join(notes_list) if notes_list else "Validated clean 24 kHz mono PCM16 reference."

    return ReferenceAudioMetrics(
        sample_rate=info.samplerate,
        channels=info.channels,
        duration_seconds=float(info.duration),
        format_name=f"{info.format}/{info.subtype}",
        clipped_samples=clipped,
        rms_dbfs=rms_dbfs,
        peak_amplitude=peak,
        notes=notes,
    )


def _format_srt_ts(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000.0)))
    hours = ms_total // 3_600_000
    rem = ms_total % 3_600_000
    minutes = rem // 60_000
    rem %= 60_000
    secs = rem // 1000
    ms = rem % 1000
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{ms:03d}"


def stitch_segments_and_export(
    segments: list[tuple[Path, str]],
    pause_ms: int,
    wav_out: Path,
    mp3_out: Path,
    srt_out: Path,
) -> StitchedAudioResult:
    """
    Stitch ordered segment WAVs with configurable inter-segment pauses, apply conservative
    peak safety attenuation (>0.95 peak only), export 24 kHz WAV + MP3 + measured SRT.
    """
    if not segments:
        raise ValueError("No completed segments provided for stitching.")

    wav_out.parent.mkdir(parents=True, exist_ok=True)
    mp3_out.parent.mkdir(parents=True, exist_ok=True)
    srt_out.parent.mkdir(parents=True, exist_ok=True)

    pause_samples = int(round(TARGET_SAMPLE_RATE * max(0, pause_ms) / 1000.0))
    silence_arr = np.zeros(pause_samples, dtype=np.float32)

    pieces: list[np.ndarray] = []
    srt_entries: list[str] = []
    cursor_sec = 0.0

    for idx, (seg_path, text_chunk) in enumerate(segments, start=1):
        if not seg_path.exists():
            raise FileNotFoundError(f"Missing segment WAV file: {seg_path}")
        y, sr = sf.read(str(seg_path), dtype="float32")
        if y.ndim > 1:
            y = np.mean(y, axis=1).astype(np.float32)
        if sr != TARGET_SAMPLE_RATE:
            raise ValueError(f"Segment {seg_path} has unexpected sample rate {sr} (expected {TARGET_SAMPLE_RATE}).")
        seg_dur = len(y) / float(TARGET_SAMPLE_RATE)
        start_sec = cursor_sec
        end_sec = start_sec + seg_dur
        srt_entries.append(
            f"{idx}\n{_format_srt_ts(start_sec)} --> {_format_srt_ts(end_sec)}\n{text_chunk}\n"
        )
        pieces.append(y)
        cursor_sec = end_sec
        if idx < len(segments) and pause_samples > 0:
            pieces.append(silence_arr)
            cursor_sec += pause_samples / float(TARGET_SAMPLE_RATE)

    stitched = np.concatenate(pieces) if len(pieces) > 1 else pieces[0]

    # Conservative peak-headroom protection: prevent digital clipping without altering normal levels
    peak = float(np.max(np.abs(stitched))) if len(stitched) else 0.0
    if peak > 0.95:
        stitched = stitched * (0.95 / peak)
        peak = float(np.max(np.abs(stitched)))

    rms = float(np.sqrt(np.mean(stitched ** 2))) if len(stitched) else 0.0
    rms_dbfs = float(20.0 * np.log10(rms + 1e-12))

    tmp_wav = wav_out.with_suffix(".tmp.wav")
    sf.write(str(tmp_wav), stitched, TARGET_SAMPLE_RATE, subtype=TARGET_SUBTYPE)
    tmp_wav.replace(wav_out)

    tmp_mp3 = mp3_out.with_suffix(".tmp.mp3")
    cmd = [
        "ffmpeg",
        "-y",
        "-v",
        "error",
        "-i",
        str(wav_out),
        "-c:a",
        "libmp3lame",
        "-b:a",
        "192k",
        str(tmp_mp3),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0 or not tmp_mp3.exists():
        if tmp_mp3.exists():
            tmp_mp3.unlink()
        raise RuntimeError(f"MP3 export failed: {proc.stderr.strip()}")
    tmp_mp3.replace(mp3_out)

    srt_out.write_text("\n".join(srt_entries), encoding="utf-8")

    info = sf.info(str(wav_out))
    return StitchedAudioResult(
        wav_path=wav_out,
        mp3_path=mp3_out,
        srt_path=srt_out,
        duration_seconds=float(info.duration),
        sample_rate=info.samplerate,
        channels=info.channels,
        format_name=f"{info.format}/{info.subtype}",
        rms_dbfs=rms_dbfs,
        peak_amplitude=peak,
    )
