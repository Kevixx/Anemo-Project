from __future__ import annotations

from uuid import UUID

from app.domain.entities import VideoRecord
from app.exceptions import StorageError


class InMemoryVideoRepository:
    def __init__(self) -> None:
        self._records: dict[UUID, VideoRecord] = {}

    def create(self, record: VideoRecord) -> VideoRecord:
        self._records[record.id] = record
        return record

    def get_by_id(self, video_id: UUID) -> VideoRecord | None:
        return self._records.get(video_id)

    def list_all(self) -> list[VideoRecord]:
        return sorted(
            self._records.values(),
            key=lambda item: item.created_at,
            reverse=True,
        )


class InMemoryVideoStorage:
    def __init__(self, *, should_fail: bool = False) -> None:
        self.should_fail = should_fail
        self.stored_objects: dict[str, bytes] = {}
        self.content_types: dict[str, str] = {}

    async def upload_video(
        self,
        *,
        object_key: str,
        content: bytes,
        content_type: str,
    ) -> str:
        if self.should_fail:
            raise StorageError("Simulated upstream storage outage.")
        self.stored_objects[object_key] = content
        self.content_types[object_key] = content_type
        return f"https://storage.test/videos/{object_key}"


class FakeDurationProber:
    def __init__(self, duration_seconds: float | None = 12.5) -> None:
        self._duration_seconds = duration_seconds

    async def probe_duration_seconds(self, content: bytes, suffix: str) -> float | None:
        del content, suffix
        return self._duration_seconds
