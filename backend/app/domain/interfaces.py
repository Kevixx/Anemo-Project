from __future__ import annotations

from typing import Protocol
from uuid import UUID

from app.domain.entities import VideoRecord


class VideoStorage(Protocol):
    async def upload_video(
        self,
        *,
        object_key: str,
        content: bytes,
        content_type: str,
    ) -> str:
        """Persist raw video bytes and return a playable video URL."""
        ...


class VideoDurationProber(Protocol):
    async def probe_duration_seconds(self, content: bytes, suffix: str) -> float | None:
        """Return clip duration in seconds, or None if unavailable."""
        ...


class VideoRepository(Protocol):
    def create(self, record: VideoRecord) -> VideoRecord: ...

    def get_by_id(self, video_id: UUID) -> VideoRecord | None: ...

    def list_all(self) -> list[VideoRecord]: ...
