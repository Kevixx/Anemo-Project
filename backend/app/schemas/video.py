from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.domain.entities import (
    AnnotationRecord,
    ChatMessageRecord,
    FrameAnalysisRecord,
    VideoRecord,
    VideoWorkspaceData,
)
from app.domain.enums import AnnotationSource, AnnotationStatus, ChatRole, VideoStatus


class VideoResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    filename: str
    video_url: str
    duration_seconds: float | None = None
    status: VideoStatus
    group_id: UUID | None = None
    group_name: str | None = None
    part_number: int | None = None
    total_parts: int | None = None
    created_at: datetime

    @classmethod
    def from_record(cls, record: VideoRecord) -> VideoResponse:
        return cls(
            id=record.id,
            filename=record.filename,
            video_url=record.video_url,
            duration_seconds=record.duration_seconds,
            status=record.status,
            group_id=record.group_id,
            group_name=record.group_name,
            part_number=record.part_number,
            total_parts=record.total_parts,
            created_at=record.created_at,
        )


class FrameAnalysisResponse(BaseModel):
    id: UUID
    video_id: UUID
    timestamp_seconds: float
    thumbnail_url: str | None = None
    has_marine_life: bool
    summary: str
    raw_model_output: dict[str, Any] | None = None
    created_at: datetime

    @classmethod
    def from_record(cls, record: FrameAnalysisRecord) -> FrameAnalysisResponse:
        return cls(
            id=record.id,
            video_id=record.video_id,
            timestamp_seconds=record.timestamp_seconds,
            thumbnail_url=record.thumbnail_url,
            has_marine_life=record.has_marine_life,
            summary=record.summary,
            raw_model_output=record.raw_model_output,
            created_at=record.created_at,
        )


def _validate_bbox(bbox: list[float] | None) -> list[float] | None:
    if bbox is None:
        return None
    if len(bbox) != 4:
        raise ValueError("bbox must contain exactly 4 normalized coordinates [x1, y1, x2, y2].")
    x1, y1, x2, y2 = (round(float(val), 4) for val in bbox)
    if not (0.0 <= x1 < x2 <= 1.0 and 0.0 <= y1 < y2 <= 1.0):
        raise ValueError("bbox coordinates must satisfy 0 <= x1 < x2 <= 1 and 0 <= y1 < y2 <= 1.")
    return [x1, y1, x2, y2]


def _validate_bboxes(bboxes: list[list[float]] | None) -> list[list[float]] | None:
    if bboxes is None:
        return None
    validated: list[list[float]] = []
    for entry in bboxes:
        cleaned = _validate_bbox(entry)
        if cleaned is not None:
            validated.append(cleaned)
    return validated


class AnnotationCreateRequest(BaseModel):
    frame_analysis_id: UUID | None = None
    timestamp_seconds: float = Field(ge=0.0)
    end_timestamp_seconds: float | None = Field(default=None, ge=0.0)
    species_label: str = Field(min_length=1, max_length=255)
    count: int = Field(default=1, ge=0, le=10000)
    notes: str = Field(default="", max_length=2000)
    bbox: list[float] | None = None
    bboxes: list[list[float]] | None = None

    @model_validator(mode="after")
    def validate_fields(self) -> AnnotationCreateRequest:
        if (
            self.end_timestamp_seconds is not None
            and self.end_timestamp_seconds < self.timestamp_seconds
        ):
            raise ValueError("end_timestamp_seconds must be >= timestamp_seconds.")
        self.bbox = _validate_bbox(self.bbox)
        self.bboxes = _validate_bboxes(self.bboxes)
        return self


class SpeciesSightingInput(BaseModel):
    species_label: str = Field(min_length=1, max_length=255)
    count: int = Field(default=1, ge=1, le=10000)
    bbox: list[float] | None = None
    bboxes: list[list[float]] | None = None

    @model_validator(mode="after")
    def validate_bbox(self) -> SpeciesSightingInput:
        self.bbox = _validate_bbox(self.bbox)
        self.bboxes = _validate_bboxes(self.bboxes)
        return self


class AnnotationBatchCreateRequest(BaseModel):
    frame_analysis_id: UUID | None = None
    timestamp_seconds: float = Field(ge=0.0)
    end_timestamp_seconds: float | None = Field(default=None, ge=0.0)
    notes: str = Field(default="", max_length=2000)
    sightings: list[SpeciesSightingInput] = Field(min_length=1, max_length=25)

    @model_validator(mode="after")
    def validate_time_range(self) -> AnnotationBatchCreateRequest:
        if (
            self.end_timestamp_seconds is not None
            and self.end_timestamp_seconds < self.timestamp_seconds
        ):
            raise ValueError("end_timestamp_seconds must be >= timestamp_seconds.")
        return self


class AnnotationUpdateRequest(BaseModel):
    timestamp_seconds: float | None = Field(default=None, ge=0.0)
    end_timestamp_seconds: float | None = Field(default=None, ge=0.0)
    clear_end_timestamp: bool = False
    species_label: str | None = Field(default=None, min_length=1, max_length=255)
    count: int | None = Field(default=None, ge=0, le=10000)
    notes: str | None = Field(default=None, max_length=2000)
    status: AnnotationStatus | None = None
    bbox: list[float] | None = None
    bboxes: list[list[float]] | None = None
    clear_bbox: bool = False

    @model_validator(mode="after")
    def validate_bbox(self) -> AnnotationUpdateRequest:
        self.bbox = _validate_bbox(self.bbox)
        self.bboxes = _validate_bboxes(self.bboxes)
        return self


class AnnotationResponse(BaseModel):
    id: UUID
    video_id: UUID
    frame_analysis_id: UUID | None = None
    timestamp_seconds: float
    end_timestamp_seconds: float | None = None
    species_label: str
    count: int
    notes: str
    bbox: list[float] | None = None
    bboxes: list[list[float]] = Field(default_factory=list)
    status: AnnotationStatus
    source: AnnotationSource
    updated_at: datetime

    @classmethod
    def from_record(cls, record: AnnotationRecord) -> AnnotationResponse:
        boxes = [list(b) for b in record.bboxes]
        if not boxes and record.bbox is not None:
            boxes = [list(record.bbox)]
        return cls(
            id=record.id,
            video_id=record.video_id,
            frame_analysis_id=record.frame_analysis_id,
            timestamp_seconds=record.timestamp_seconds,
            end_timestamp_seconds=record.end_timestamp_seconds,
            species_label=record.species_label,
            count=record.count,
            notes=record.notes,
            bbox=list(record.bbox) if record.bbox is not None else (boxes[0] if boxes else None),
            bboxes=boxes,
            status=record.status,
            source=record.source,
            updated_at=record.updated_at,
        )


class ChatMessageResponse(BaseModel):
    id: UUID
    video_id: UUID
    role: ChatRole
    content: str
    cited_timestamps: list[float] = Field(default_factory=list)
    created_at: datetime

    @classmethod
    def from_record(cls, record: ChatMessageRecord) -> ChatMessageResponse:
        return cls(
            id=record.id,
            video_id=record.video_id,
            role=record.role,
            content=record.content,
            cited_timestamps=record.cited_timestamps,
            created_at=record.created_at,
        )


class VideoWorkspaceResponse(BaseModel):
    video: VideoResponse
    frame_analyses: list[FrameAnalysisResponse] = Field(default_factory=list)
    annotations: list[AnnotationResponse] = Field(default_factory=list)
    chat_messages: list[ChatMessageResponse] = Field(default_factory=list)

    @classmethod
    def from_workspace(cls, data: VideoWorkspaceData) -> VideoWorkspaceResponse:
        return cls(
            video=VideoResponse.from_record(data.video),
            frame_analyses=[
                FrameAnalysisResponse.from_record(item) for item in data.frame_analyses
            ],
            annotations=[AnnotationResponse.from_record(item) for item in data.annotations],
            chat_messages=[ChatMessageResponse.from_record(item) for item in data.chat_messages],
        )


class HealthResponse(BaseModel):
    status: str
    storage_backend: str
