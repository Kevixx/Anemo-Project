from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.domain.enums import AnnotationSource, AnnotationStatus, ChatRole, VideoStatus
from app.infrastructure.db.session import Base


class VideoORM(Base):
    __tablename__ = "videos"

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    video_url: Mapped[str] = mapped_column(String(2048), nullable=False)
    duration_seconds: Mapped[float | None] = mapped_column(Float, nullable=True)
    status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default=VideoStatus.UPLOADED.value,
    )
    group_id: Mapped[UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True, index=True)
    group_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    part_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    total_parts: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(UTC),
    )


class FrameAnalysisORM(Base):
    __tablename__ = "frame_analyses"

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True)
    video_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("videos.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    timestamp_seconds: Mapped[float] = mapped_column(Float, nullable=False)
    thumbnail_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    has_marine_life: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False, default="")
    raw_model_output: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(UTC),
    )


class AnnotationORM(Base):
    __tablename__ = "annotations"

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True)
    video_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("videos.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    frame_analysis_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("frame_analyses.id", ondelete="SET NULL"),
        nullable=True,
    )
    timestamp_seconds: Mapped[float] = mapped_column(Float, nullable=False)
    end_timestamp_seconds: Mapped[float | None] = mapped_column(Float, nullable=True)
    species_label: Mapped[str] = mapped_column(String(255), nullable=False)
    count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    bbox: Mapped[list[float] | None] = mapped_column(JSON, nullable=True)
    bboxes: Mapped[list[list[float]] | None] = mapped_column(JSON, nullable=True)
    status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default=AnnotationStatus.PREDICTED.value,
    )
    source: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default=AnnotationSource.AUTO_SCAN.value,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(UTC),
    )


class ChatMessageORM(Base):
    __tablename__ = "chat_messages"

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True)
    video_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("videos.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    role: Mapped[str] = mapped_column(String(32), nullable=False, default=ChatRole.USER.value)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    cited_timestamps: Mapped[list[float]] = mapped_column(JSON, nullable=False, default=list)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(UTC),
    )
