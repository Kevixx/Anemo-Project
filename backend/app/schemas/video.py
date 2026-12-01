from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.domain.entities import VideoRecord
from app.domain.enums import VideoStatus


class VideoResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    filename: str
    video_url: str
    duration_seconds: float | None = None
    status: VideoStatus
    created_at: datetime

    @classmethod
    def from_record(cls, record: VideoRecord) -> VideoResponse:
        return cls(
            id=record.id,
            filename=record.filename,
            video_url=record.video_url,
            duration_seconds=record.duration_seconds,
            status=record.status,
            created_at=record.created_at,
        )


class VideoWorkspaceResponse(BaseModel):
    video: VideoResponse
    frame_analyses: list[dict[str, Any]] = Field(default_factory=list)
    annotations: list[dict[str, Any]] = Field(default_factory=list)
    chat_messages: list[dict[str, Any]] = Field(default_factory=list)


class HealthResponse(BaseModel):
    status: str
    storage_backend: str
