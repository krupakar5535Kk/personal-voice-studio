"""Shared OS-level exclusive lock protecting the 16 GB Mac from duplicate SPRING_F5 + Vocos loads."""

from __future__ import annotations

import fcntl
import os
from pathlib import Path


class SharedEngineLock:
    """
    Non-blocking OS-level fcntl.flock lock (`data/logs/pvs_engine.lock`).

    Both the local FastAPI VoiceEngineService and the cloud worker must acquire
    this lock before loading SPRING_F5 + Vocos into RAM. Because fcntl locks are
    kernel-managed, unexpected process termination (SIGKILL/crash) automatically
    releases the lock without deleting files by name.
    """

    def __init__(self, lock_path: Path) -> None:
        self.lock_path = lock_path
        self._fd: int | None = None

    @property
    def held(self) -> bool:
        return self._fd is not None

    def acquire(self) -> bool:
        if self._fd is not None:
            return True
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
