from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any
from uuid import UUID

from app.domain.enums import AnnotationSource, AnnotationStatus, ChatRole, VideoStatus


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
class FrameAnalysisRecord:
    id: UUID
    video_id: UUID
    timestamp_seconds: float
    thumbnail_url: str | None
    has_marine_life: bool
    summary: str
    raw_model_output: dict[str, Any] | None
    created_at: datetime


@dataclass(frozen=True, slots=True)
class AnnotationRecord:
    id: UUID
    video_id: UUID
    frame_analysis_id: UUID | None
    timestamp_seconds: float
    species_label: str
    count: int
    notes: str
    status: AnnotationStatus
    source: AnnotationSource
    updated_at: datetime
    end_timestamp_seconds: float | None = None


@dataclass(frozen=True, slots=True)
class ChatMessageRecord:
    id: UUID
    video_id: UUID
    role: ChatRole
    content: str
    cited_timestamps: list[float]
    created_at: datetime


@dataclass(frozen=True, slots=True)
class VideoWorkspaceData:
    video: VideoRecord
    frame_analyses: list[FrameAnalysisRecord]
    annotations: list[AnnotationRecord]
    chat_messages: list[ChatMessageRecord]


@dataclass(frozen=True, slots=True)
class VideoUploadPayload:
    filename: str
    content_type: str
    content: bytes
