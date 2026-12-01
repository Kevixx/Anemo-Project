from __future__ import annotations

from uuid import UUID

from app.domain.entities import AuthenticatedUser, AuthSession, VideoRecord
from app.exceptions import AuthenticationError, StorageError


class FakeAuthProvider:
    VALID_EMAIL = "biologist@anemo.test"
    VALID_PASSWORD = "correct-password"
    VALID_ACCESS_TOKEN = "fake-jwt-access-token"
    VALID_REFRESH_TOKEN = "fake-refresh-token"
    USER = AuthenticatedUser(id="user-123", email=VALID_EMAIL)

    async def sign_in_with_password(self, *, email: str, password: str) -> AuthSession:
        if email != self.VALID_EMAIL or password != self.VALID_PASSWORD:
            raise AuthenticationError("Invalid email or password.")
        return AuthSession(
            access_token=self.VALID_ACCESS_TOKEN,
            refresh_token=self.VALID_REFRESH_TOKEN,
            expires_in=3600,
            user=self.USER,
        )

    async def refresh_session(self, *, refresh_token: str) -> AuthSession:
        if refresh_token != self.VALID_REFRESH_TOKEN:
            raise AuthenticationError("Session expired. Please sign in again.")
        return AuthSession(
            access_token="refreshed-jwt-access-token",
            refresh_token=self.VALID_REFRESH_TOKEN,
            expires_in=3600,
            user=self.USER,
        )

    async def verify_access_token(self, access_token: str) -> AuthenticatedUser:
        if access_token not in (self.VALID_ACCESS_TOKEN, "refreshed-jwt-access-token"):
            raise AuthenticationError("Session expired or invalid token. Please sign in again.")
        return self.USER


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

    def delete(self, video_id: UUID) -> bool:
        return self._records.pop(video_id, None) is not None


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
        return object_key

    async def resolve_playback_url(self, stored_ref: str) -> str:
        return f"https://storage.test/signed/{stored_ref}?token=signed123"

    async def delete_video(self, stored_ref: str) -> None:
        self.stored_objects.pop(stored_ref, None)


class FakeDurationProber:
    def __init__(self, duration_seconds: float | None = 12.5) -> None:
        self._duration_seconds = duration_seconds

    async def probe_duration_seconds(self, content: bytes, suffix: str) -> float | None:
        del content, suffix
        return self._duration_seconds
