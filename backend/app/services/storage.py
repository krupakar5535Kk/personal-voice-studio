"""Safe local file storage, upload validation, and path traversal protection."""

from __future__ import annotations

import hashlib
import re
from pathlib import Path
from uuid import uuid4


ALLOWED_AUDIO_EXTENSIONS = {".wav", ".mp3", ".mp4", ".m4a", ".flac", ".ogg"}
_SAFE_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{1,64}$")
_SAFE_FILENAME_RE = re.compile(r"[^a-zA-Z0-9._-]+")


class SecurityPathError(ValueError):
    """Raised when a path or identifier fails traversal or format validation."""


def new_id(prefix: str = "") -> str:
    """Generate a collision-free identifier."""
    token = uuid4().hex[:16]
    return f"{prefix}_{token}" if prefix else token


def validate_safe_id(value: str, label: str = "id") -> str:
    """Validate that an identifier contains only safe characters."""
    if not value or not _SAFE_ID_RE.match(value):
        raise SecurityPathError(f"Invalid {label}: contains unsafe characters or length")
    return value


def sanitize_filename(filename: str) -> str:
    """Return a safe basename without directory traversal components."""
    base = Path(filename or "upload.wav").name
    cleaned = _SAFE_FILENAME_RE.sub("_", base).strip("._")
    if not cleaned:
        cleaned = "audio.wav"
    return cleaned


def validate_audio_extension(filename: str) -> str:
    """Verify the uploaded filename has an allowed audio/container extension."""
    suffix = Path(filename).suffix.lower()
    if suffix not in ALLOWED_AUDIO_EXTENSIONS:
        allowed = ", ".join(sorted(ALLOWED_AUDIO_EXTENSIONS))
        raise ValueError(f"Unsupported audio file extension '{suffix}'. Allowed: {allowed}")
    return suffix


def resolve_within_base(base_dir: Path, target_path: str | Path) -> Path:
    """Resolve target_path and guarantee it remains strictly inside base_dir."""
    base_resolved = base_dir.resolve()
    candidate = Path(target_path)
    if not candidate.is_absolute():
        candidate = base_resolved / candidate
    resolved = candidate.resolve()
    try:
        resolved.relative_to(base_resolved)
    except ValueError as exc:
        raise SecurityPathError(f"Path traversal blocked: '{target_path}' escapes '{base_resolved}'") from exc
    return resolved


def sha256_file(path: Path) -> str:
    """Compute SHA256 hex digest of a local file."""
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        while chunk := fh.read(4 * 1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest()
