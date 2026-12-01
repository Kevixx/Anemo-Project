from __future__ import annotations

from pathlib import Path
from urllib.parse import quote

from starlette.concurrency import run_in_threadpool

from app.exceptions import StorageError


class LocalVideoStorage:
    """Local filesystem storage adapter for offline/development runs."""

    def __init__(self, *, upload_dir: Path, public_api_base_url: str) -> None:
        self._upload_dir = upload_dir
        self._public_api_base_url = public_api_base_url.rstrip("/")

    async def upload_video(
        self,
        *,
        object_key: str,
        content: bytes,
        content_type: str,
    ) -> str:
        del content_type
        safe_name = Path(object_key).name
        target_path = self._upload_dir / safe_name

        try:
            await run_in_threadpool(self._write_bytes, target_path, content)
        except OSError as exc:
            raise StorageError(f"Failed to store uploaded video locally: {exc}") from exc

        encoded_name = quote(safe_name)
        return f"{self._public_api_base_url}/media/{encoded_name}"

    async def resolve_playback_url(self, stored_ref: str) -> str:
        return stored_ref

    async def download_video(self, stored_ref: str) -> bytes:
        filename = Path(stored_ref.split("?")[0]).name
        target_path = self._upload_dir / filename
        try:
            return await run_in_threadpool(target_path.read_bytes)
        except OSError as exc:
            raise StorageError(f"Failed to read local video file: {exc}") from exc

    async def delete_video(self, stored_ref: str) -> None:
        filename = Path(stored_ref.split("?")[0]).name
        if not filename:
            return
        target_path = self._upload_dir / filename
        await run_in_threadpool(self._unlink_if_exists, target_path)

    def _write_bytes(self, target_path: Path, content: bytes) -> None:
        self._upload_dir.mkdir(parents=True, exist_ok=True)
        target_path.write_bytes(content)

    @staticmethod
    def _unlink_if_exists(target_path: Path) -> None:
        target_path.unlink(missing_ok=True)
