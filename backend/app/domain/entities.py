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
    group_id: UUID | None = None
    group_name: str | None = None
    part_number: int | None = None
    total_parts: int | None = None


@dataclass(frozen=True, slots=True)
class VideoChunk:
    part_number: int
    content: bytes
    duration_seconds: float | None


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
    bbox: tuple[float, float, float, float] | None = None
    bboxes: tuple[tuple[float, float, float, float], ...] = ()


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


@dataclass(frozen=True, slots=True)
class SampledFrame:
    timestamp_seconds: float
    jpeg_bytes: bytes


@dataclass(frozen=True, slots=True)
class DetectedSpecies:
    species_label: str
    count: int
    notes: str
    bbox: tuple[float, float, float, float] | None = None
    bboxes: tuple[tuple[float, float, float, float], ...] = ()


@dataclass(frozen=True, slots=True)
class VisionFrameResult:
    has_marine_life: bool
    summary: str
    detections: list[DetectedSpecies]
    raw_output: dict[str, Any]


@dataclass(frozen=True, slots=True)
class VideoAnalysisSummary:
    video: VideoRecord
    frame_analyses: list[FrameAnalysisRecord]
    annotations: list[AnnotationRecord]
    frames_scanned: int
    new_frames_scanned: int
    scan_pass: int
    offset_seconds: float
    active_frames_count: int
    empty_frames_count: int


@dataclass(frozen=True, slots=True)
class FrameInspectionSummary:
    video: VideoRecord
    frame_analysis: FrameAnalysisRecord
    new_annotations: list[AnnotationRecord]
    frame_analyses: list[FrameAnalysisRecord]
    annotations: list[AnnotationRecord]
