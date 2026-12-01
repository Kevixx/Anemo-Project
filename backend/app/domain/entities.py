from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from app.domain.enums import VideoStatus


@dataclass(frozen=True, slots=True)
class AuthenticatedUser:
    id: str
    email: str


@dataclass(frozen=True, slots=True)
class AuthSession:
    access_token: str
    refresh_token: str
    expires_in: int
    user: AuthenticatedUser


@dataclass(frozen=True, slots=True)
class VideoRecord:
    id: UUID
    filename: str
    video_url: str
    duration_seconds: float | None
    status: VideoStatus
    created_at: datetime


@dataclass(frozen=True, slots=True)
class VideoUploadPayload:
    filename: str
    content_type: str
    content: bytes
