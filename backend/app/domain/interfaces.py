from __future__ import annotations

from typing import Protocol
from uuid import UUID

from app.domain.entities import AuthenticatedUser, AuthSession, VideoRecord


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


class VideoDurationProber(Protocol):
    async def probe_duration_seconds(self, content: bytes, suffix: str) -> float | None:
        """Return clip duration in seconds, or None if unavailable."""
        ...


class VideoRepository(Protocol):
    def create(self, record: VideoRecord) -> VideoRecord: ...

    def get_by_id(self, video_id: UUID) -> VideoRecord | None: ...

    def list_all(self) -> list[VideoRecord]: ...
