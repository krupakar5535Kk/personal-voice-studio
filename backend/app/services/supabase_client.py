"""Outbound-only HTTPS Supabase client for the Mac cloud worker."""

from __future__ import annotations

import logging
import os
import random
import re
import subprocess
import threading
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx


logger = logging.getLogger("pvs.cloud_supabase")

KEYCHAIN_SERVICE_NAME = "pvs-supabase-service-role-key"
_SUPABASE_HOST_RE = re.compile(r"^https://([a-z0-9]{15,30})\.supabase\.co$")
MAX_CLOUD_OBJECT_BYTES = 45 * 1024 * 1024  # 45 MB (47,185,920 bytes)
MAX_STORAGE_PATH_LENGTH = 512
REF_STORAGE_BUCKET = "voice-references"
OUTPUT_STORAGE_BUCKET = "generated-outputs"
ALLOWED_STORAGE_BUCKETS = frozenset({REF_STORAGE_BUCKET, OUTPUT_STORAGE_BUCKET})
_ENCODED_UNSAFE_RE = re.compile(r"%(?:2e|2f|5c|00|3f|23)", re.IGNORECASE)


class SupabaseWorkerError(RuntimeError):
    """Raised on Supabase authentication, RPC, or storage errors (never contains secrets)."""


def validate_owner_storage_path(object_path: str | None, owner_id: str, expected_bucket: str) -> str:
    """Validate raw storage path before any normalization; strictly scoped under `<owner_id>/`."""
    if expected_bucket not in ALLOWED_STORAGE_BUCKETS:
        raise SupabaseWorkerError(f"Unapproved storage bucket '{expected_bucket}'.")
    try:
        normalized_owner = str(uuid.UUID(str(owner_id)))
    except Exception as exc:
        raise SupabaseWorkerError("Invalid owner_id UUID.") from exc

    if not object_path or not isinstance(object_path, str):
        raise SupabaseWorkerError("Storage path is missing.")
    if len(object_path) > MAX_STORAGE_PATH_LENGTH:
        raise SupabaseWorkerError("Storage path exceeds maximum allowed length.")
    if object_path != object_path.strip():
        raise SupabaseWorkerError("Storage path must not contain leading or trailing whitespace.")
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in object_path):
        raise SupabaseWorkerError("Storage path contains forbidden control characters.")
    if (
        object_path.startswith("/")
        or object_path.endswith("/")
        or "\\" in object_path
        or "//" in object_path
        or "://" in object_path
        or "?" in object_path
        or "#" in object_path
    ):
        raise SupabaseWorkerError("Invalid raw storage path format.")
    if _ENCODED_UNSAFE_RE.search(object_path):
        raise SupabaseWorkerError("Storage path contains forbidden percent-encoded sequence.")

    segments = object_path.split("/")
    if len(segments) < 2 or segments[0] != normalized_owner:
        raise SupabaseWorkerError("Storage path does not match job owner_id prefix.")
    if any(seg in ("", ".", "..") or ".." in seg for seg in segments):
        raise SupabaseWorkerError("Storage path contains forbidden dot or empty segment.")
    return object_path


def read_keychain_service_role_key(service_name: str = KEYCHAIN_SERVICE_NAME) -> str:
    """Retrieve the Supabase service-role secret from macOS Keychain without logging it."""
    proc = subprocess.run(
        ["security", "find-generic-password", "-s", service_name, "-w"],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise SupabaseWorkerError(
            f"Missing Keychain credential '{service_name}' (exit {proc.returncode})."
        )
    secret = proc.stdout.strip()
    if not secret:
        raise SupabaseWorkerError(f"Empty Keychain credential '{service_name}'.")
    return secret


def get_configured_supabase_url() -> str:
    """Resolve Supabase URL from environment (`PVS_SUPABASE_URL` or `PVS_EXPECTED_PROJECT_REF`)."""
    raw = os.environ.get("PVS_SUPABASE_URL", "").strip()
    if raw:
        return validate_project_url(raw)
    ref = os.environ.get("PVS_EXPECTED_PROJECT_REF", "").strip()
    if ref:
        return validate_project_url(f"https://{ref}.supabase.co", expected_ref=ref)
    raise SupabaseWorkerError(
        "Missing PVS_SUPABASE_URL or PVS_EXPECTED_PROJECT_REF in worker environment."
    )


def validate_project_url(url: str, expected_ref: str | None = None) -> str:
    """Ensure the worker only connects to a valid HTTPS Supabase project host (pinned when expected_ref is set)."""
    normalized = url.strip().rstrip("/")
    match = _SUPABASE_HOST_RE.match(normalized)
    if not match:
        raise SupabaseWorkerError(
            f"Refusing to connect to unapproved or malformed Supabase URL '{normalized}'."
        )
    pinned_ref = (expected_ref if expected_ref is not None else os.environ.get("PVS_EXPECTED_PROJECT_REF", "")).strip()
    if pinned_ref and normalized != f"https://{pinned_ref}.supabase.co":
        raise SupabaseWorkerError(
            f"Refusing to connect to unapproved Supabase URL '{normalized}' (expected ref '{pinned_ref}')."
        )
    return normalized


@dataclass(frozen=True)
class CloudCredentials:
    supabase_url: str
    service_role_key: str


class SupabaseWorkerClient:
    """Thread-safe outbound HTTPS client for Supabase PostgREST, RPCs, and Storage."""

    def __init__(self, creds: CloudCredentials, timeout_s: float = 30.0) -> None:
        self._url = validate_project_url(creds.supabase_url)
        self._key = creds.service_role_key
        self._timeout = timeout_s
        self._client_lock = threading.Lock()
        self._client = httpx.Client(timeout=self._timeout)

    def _reset_client(self) -> None:
        """Close and replace the underlying httpx.Client after a transport failure or wake."""
        with self._client_lock:
            old = self._client
            self._client = httpx.Client(timeout=self._timeout)
        try:
            old.close()
        except Exception:
            pass

    def close(self) -> None:
        with self._client_lock:
            self._client.close()

    def _headers(self, extra: dict[str, str] | None = None) -> dict[str, str]:
        headers = {
            "apikey": self._key,
            "Authorization": f"Bearer {self._key}",
        }
        if extra:
            headers.update(extra)
        return headers

    def _request(
        self,
        method: str,
        path: str,
        *,
        json_body: Any = None,
        content: bytes | None = None,
        extra_headers: dict[str, str] | None = None,
        retries: int = 3,
    ) -> httpx.Response:
        url = f"{self._url}{path}"
        last_exc: Exception | None = None
        for attempt in range(1, retries + 1):
            try:
                with self._client_lock:
                    client = self._client
                resp = client.request(
                    method,
                    url,
                    headers=self._headers(extra_headers),
                    json=json_body,
                    content=content,
                )
                if resp.status_code in (502, 503, 504) and attempt < retries:
                    delay = min(8.0, 0.5 * (2 ** (attempt - 1))) + random.uniform(0.0, 0.25)
                    time.sleep(delay)
                    continue
                return resp
            except httpx.TransportError as exc:
                last_exc = exc
                logger.warning(
                    "Outbound HTTPS %s %s transient error (attempt %d/%d): %s",
                    method,
                    path,
                    attempt,
                    retries,
                    type(exc).__name__,
                )
                self._reset_client()
                if attempt < retries:
                    delay = min(8.0, 0.5 * (2 ** (attempt - 1))) + random.uniform(0.0, 0.25)
                    time.sleep(delay)
        raise SupabaseWorkerError(
            f"Outbound HTTPS {method} {path} failed after {retries} attempts: {type(last_exc).__name__}"
        )

    def verify_connection(self) -> None:
        """Validate the Keychain secret against the expected Supabase project."""
        resp = self._request("GET", "/rest/v1/app_settings?key=eq.frozen_engine_config&select=key")
        if resp.status_code != 200:
            raise SupabaseWorkerError(
                f"Supabase credential validation failed with HTTP {resp.status_code}."
            )

    def rpc(self, fn_name: str, params: dict[str, Any] | None = None) -> Any:
        resp = self._request(
            "POST",
            f"/rest/v1/rpc/{fn_name}",
            json_body=params or {},
            extra_headers={"Content-Type": "application/json"},
        )
        if resp.status_code >= 400:
            detail = self._safe_error_detail(resp)
            raise SupabaseWorkerError(f"RPC {fn_name} failed (HTTP {resp.status_code}): {detail}")
        return resp.json() if resp.content else None

    @staticmethod
    def _safe_error_detail(resp: httpx.Response) -> str:
        try:
            payload = resp.json()
            if isinstance(payload, dict):
                return str(payload.get("message") or payload.get("error") or payload.get("hint") or "error")
        except Exception:
            pass
        return f"HTTP {resp.status_code}"

    def upsert_heartbeat(
        self,
        worker_id: str,
        engine_ready: bool,
        current_job_id: str | None,
        host_info: dict[str, Any],
    ) -> None:
        from datetime import datetime, timezone

        now = datetime.now(timezone.utc).isoformat()
        resp = self._request(
            "POST",
            "/rest/v1/worker_heartbeats?on_conflict=worker_id",
            json_body={
                "worker_id": worker_id,
                "last_seen_at": now,
                "engine_ready": engine_ready,
                "current_job_id": current_job_id,
                "host_info": host_info,
                "updated_at": now,
            },
            extra_headers={
                "Content-Type": "application/json",
                "Prefer": "resolution=merge-duplicates,return=minimal",
            },
        )
        if resp.status_code >= 400:
            raise SupabaseWorkerError(f"Heartbeat upsert failed (HTTP {resp.status_code})")

    def claim_next_job(self, worker_id: str, lease_seconds: int = 300) -> dict[str, Any] | None:
        rows = self.rpc("claim_next_job", {"p_worker_id": worker_id, "p_lease_seconds": lease_seconds})
        if isinstance(rows, list) and rows:
            return rows[0]
        return None

    def start_claimed_job(self, job_id: str, worker_id: str) -> dict[str, Any]:
        return self.rpc("start_claimed_job", {"p_job_id": job_id, "p_worker_id": worker_id})

    def renew_job_lease(self, job_id: str, worker_id: str, lease_seconds: int = 300) -> tuple[bool, bool]:
        rows = self.rpc(
            "renew_job_lease",
            {"p_job_id": job_id, "p_worker_id": worker_id, "p_lease_seconds": lease_seconds},
        )
        if isinstance(rows, list) and rows:
            return bool(rows[0].get("renewed")), bool(rows[0].get("cancel_requested"))
        return False, False

    def update_segment_progress(
        self,
        job_id: str,
        worker_id: str,
        segment_index: int,
        status: str,
        duration_seconds: float | None = None,
        generation_time_seconds: float | None = None,
        error_message: str | None = None,
    ) -> dict[str, Any]:
        return self.rpc(
            "update_segment_progress",
            {
                "p_job_id": job_id,
                "p_worker_id": worker_id,
                "p_segment_index": segment_index,
                "p_status": status,
                "p_duration_seconds": duration_seconds,
                "p_generation_time_seconds": generation_time_seconds,
                "p_error_message": error_message,
            },
        )

    def complete_cloud_job(self, payload: dict[str, Any]) -> dict[str, Any]:
        return self.rpc("complete_cloud_job", payload)

    def fail_cloud_job(
        self, job_id: str, worker_id: str, error_message: str, partial: bool = False
    ) -> dict[str, Any]:
        return self.rpc(
            "fail_cloud_job",
            {
                "p_job_id": job_id,
                "p_worker_id": worker_id,
                "p_error_message": error_message[:500],
                "p_partial": partial,
            },
        )

    def mark_job_cancelled(self, job_id: str, worker_id: str) -> None:
        from datetime import datetime, timezone

        now = datetime.now(timezone.utc).isoformat()
        self._request(
            "PATCH",
            f"/rest/v1/generation_segments?job_id=eq.{job_id}&status=in.(pending,running)",
            json_body={"status": "cancelled", "updated_at": now},
            extra_headers={"Content-Type": "application/json"},
        )
        resp = self._request(
            "PATCH",
            f"/rest/v1/generation_jobs?id=eq.{job_id}&locked_by=eq.{worker_id}",
            json_body={
                "status": "cancelled",
                "locked_by": None,
                "lease_expires_at": None,
                "updated_at": now,
            },
            extra_headers={"Content-Type": "application/json"},
        )
        if resp.status_code >= 400:
            raise SupabaseWorkerError(f"Failed to mark job cancelled (HTTP {resp.status_code})")

    def get_recording(self, recording_id: str) -> dict[str, Any]:
        resp = self._request("GET", f"/rest/v1/voice_profile_recordings?id=eq.{recording_id}&select=*")
        if resp.status_code != 200:
            raise SupabaseWorkerError(f"Failed to fetch recording {recording_id} (HTTP {resp.status_code})")
        rows = resp.json()
        if not rows:
            raise SupabaseWorkerError(f"Recording {recording_id} not found.")
        return rows[0]

    def get_job_segments(self, job_id: str) -> list[dict[str, Any]]:
        resp = self._request(
            "GET",
            f"/rest/v1/generation_segments?job_id=eq.{job_id}&select=*&order=segment_index.asc",
        )
        if resp.status_code != 200:
            raise SupabaseWorkerError(f"Failed to fetch segments for {job_id} (HTTP {resp.status_code})")
        return resp.json()

    def download_storage_object(self, bucket: str, object_path: str, dest_path: Path) -> Path:
        if bucket not in ALLOWED_STORAGE_BUCKETS:
            raise SupabaseWorkerError(f"Refusing download from unapproved bucket '{bucket}'.")
        dest_path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = dest_path.with_suffix(dest_path.suffix + ".tmp")
        resp = self._request("GET", f"/storage/v1/object/{bucket}/{object_path}")
        if resp.status_code != 200:
            raise SupabaseWorkerError(
                f"Storage download failed for {bucket}/{object_path} (HTTP {resp.status_code})."
            )
        tmp_path.write_bytes(resp.content)
        tmp_path.replace(dest_path)
        return dest_path

    def upload_storage_object(
        self,
        bucket: str,
        object_path: str,
        src_path: Path,
        content_type: str,
        *,
        owner_id: str,
    ) -> int:
        if bucket != OUTPUT_STORAGE_BUCKET and bucket != REF_STORAGE_BUCKET:
            raise SupabaseWorkerError(f"Refusing upload to unapproved bucket '{bucket}'.")
        validated_path = validate_owner_storage_path(object_path, owner_id, bucket)
        if not src_path.exists():
            raise SupabaseWorkerError(f"Missing local upload file: {src_path.name}")
        size_bytes = src_path.stat().st_size
        if size_bytes <= 0:
            raise SupabaseWorkerError(f"Refusing to upload empty file: {src_path.name}")
        if size_bytes > MAX_CLOUD_OBJECT_BYTES:
            raise SupabaseWorkerError(
                f"File {src_path.name} ({size_bytes} bytes) exceeds 45 MB cloud upload limit."
            )

        data = src_path.read_bytes()
        resp = self._request(
            "POST",
            f"/storage/v1/object/{bucket}/{validated_path}",
            content=data,
            extra_headers={
                "Content-Type": content_type,
                "x-upsert": "true",
            },
        )
        if resp.status_code >= 400:
            raise SupabaseWorkerError(
                f"Storage upload failed for {bucket}/{validated_path} (HTTP {resp.status_code})."
            )

        # Verify uploaded object exists, identifies expected bucket/path, and matches exact byte size
        verify = self._request("GET", f"/storage/v1/object/info/{bucket}/{validated_path}")
        if verify.status_code != 200:
            raise SupabaseWorkerError(
                f"Storage upload verification failed for {bucket}/{validated_path} (HTTP {verify.status_code})."
            )
        info = verify.json() if verify.content else {}
        if not isinstance(info, dict):
            raise SupabaseWorkerError("Storage upload verification returned invalid metadata.")
        remote_bucket = info.get("bucket_id")
        if remote_bucket != bucket:
            raise SupabaseWorkerError(
                f"Uploaded object bucket mismatch: expected '{bucket}', got '{remote_bucket}'."
            )
        remote_name = info.get("name")
        if remote_name != validated_path:
            raise SupabaseWorkerError(
                f"Uploaded object path mismatch: expected '{validated_path}', got '{remote_name}'."
            )
        meta = info.get("metadata") if isinstance(info.get("metadata"), dict) else {}
        remote_size = meta.get("size") if meta.get("size") is not None else info.get("size")
        if remote_size is None or int(remote_size) != size_bytes:
            raise SupabaseWorkerError(
                f"Uploaded object size mismatch for {bucket}/{validated_path}: expected {size_bytes}, got {remote_size}."
            )
        return size_bytes
