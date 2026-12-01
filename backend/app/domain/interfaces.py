from __future__ import annotations

from typing import Protocol
from uuid import UUID

from app.domain.entities import (
    AnnotationRecord,
    AuthenticatedUser,
    AuthSession,
    ChatMessageRecord,
    FrameAnalysisRecord,
    SampledFrame,
    VideoChunk,
    VideoRecord,
    VisionFrameResult,
)
from app.domain.enums import VideoStatus


class AuthProvider(Protocol):
    async def sign_in_with_password(self, *, email: str, password: str) -> AuthSession: ...

    async def refresh_session(self, *, refresh_token: str) -> AuthSession: ...

    async def verify_access_token(self, access_token: str) -> AuthenticatedUser: ...


class VideoStorage(Protocol):
    async def upload_video(
        self,
        *,
        object_key: str,
        content: bytes,
        content_type: str,
    ) -> str:
        """Persist raw video bytes and return a stored object reference."""
        ...

    async def resolve_playback_url(self, stored_ref: str) -> str:
        """Resolve a stored object reference into a playable (possibly signed) URL."""
        ...

    async def download_video(self, stored_ref: str) -> bytes:
        """Download raw video bytes for server-side frame sampling."""
        ...

    async def delete_video(self, stored_ref: str) -> None:
        """Remove a stored video object if it exists."""
        ...


class VideoDurationProber(Protocol):
    async def probe_duration_seconds(self, content: bytes, suffix: str) -> float | None:
        """Return clip duration in seconds, or None if unavailable."""
        ...


class VideoSplitter(Protocol):
    async def split_video(
        self,
        *,
        content: bytes,
        suffix: str,
        target_chunk_bytes: int,
    ) -> list[VideoChunk]:
        """Split an oversized video into playable chunks under target_chunk_bytes."""
        ...


class FrameSampler(Protocol):
    async def sample_frames(
        self,
        *,
        video_bytes: bytes,
        suffix: str,
        interval_seconds: float,
        max_frames: int,
        offset_seconds: float = 0.0,
        exclude_timestamps: list[float] | None = None,
    ) -> list[SampledFrame]:
        """Extract representative JPEG keyframes across the clip."""
        ...

    async def extract_single_frame(
        self,
        *,
        video_bytes: bytes,
        suffix: str,
        timestamp_seconds: float,
    ) -> SampledFrame:
        """Extract one JPEG frame at a specific timestamp."""
        ...


class FrameVisionAnalyzer(Protocol):
    async def analyze_frame(
        self,
        *,
        jpeg_bytes: bytes,
        timestamp_seconds: float,
        custom_prompt: str | None = None,
    ) -> VisionFrameResult:
        """Analyse a single underwater video frame for marine life."""
        ...


class VideoChatClient(Protocol):
    async def answer_question(
        self,
        *,
        system_prompt: str,
        messages: list[dict[str, str]],
    ) -> str:
        """Generate a grounded biologist-friendly answer from video analysis context."""
        ...


class VideoRepository(Protocol):
    def create(self, record: VideoRecord) -> VideoRecord: ...

    def get_by_id(self, video_id: UUID) -> VideoRecord | None: ...

    def list_all(self) -> list[VideoRecord]: ...

    def update_status(self, video_id: UUID, status: VideoStatus) -> VideoRecord | None: ...

    def delete(self, video_id: UUID) -> bool: ...


class FrameAnalysisRepository(Protocol):
    def create_many(self, records: list[FrameAnalysisRecord]) -> list[FrameAnalysisRecord]: ...

    def list_by_video_id(self, video_id: UUID) -> list[FrameAnalysisRecord]: ...

    def delete_by_video_id(self, video_id: UUID) -> None: ...


class AnnotationRepository(Protocol):
    def create(self, record: AnnotationRecord) -> AnnotationRecord: ...

    def create_many(self, records: list[AnnotationRecord]) -> list[AnnotationRecord]: ...

    def get_by_id(self, annotation_id: UUID) -> AnnotationRecord | None: ...

    def update(self, record: AnnotationRecord) -> AnnotationRecord: ...

    def list_by_video_id(self, video_id: UUID) -> list[AnnotationRecord]: ...

    def delete(self, annotation_id: UUID) -> bool: ...

    def delete_auto_scan_by_video_id(self, video_id: UUID) -> None: ...


class ChatMessageRepository(Protocol):
    def create(self, record: ChatMessageRecord) -> ChatMessageRecord: ...

    def list_by_video_id(self, video_id: UUID) -> list[ChatMessageRecord]: ...
