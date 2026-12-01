from __future__ import annotations

from datetime import UTC
from uuid import UUID

from sqlalchemy import delete as sql_delete
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.domain.entities import VideoRecord
from app.domain.enums import VideoStatus
from app.exceptions import StorageError
from app.infrastructure.db.models import AnnotationORM, ChatMessageORM, FrameAnalysisORM, VideoORM


class SqlAlchemyVideoRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def create(self, record: VideoRecord) -> VideoRecord:
        orm_row = VideoORM(
            id=record.id,
            filename=record.filename,
            video_url=record.video_url,
            duration_seconds=record.duration_seconds,
            status=record.status.value,
            group_id=record.group_id,
            group_name=record.group_name,
            part_number=record.part_number,
            total_parts=record.total_parts,
            created_at=record.created_at,
        )
        try:
            self._session.add(orm_row)
            self._session.commit()
            self._session.refresh(orm_row)
        except SQLAlchemyError as exc:
            self._session.rollback()
            raise StorageError("Failed to save video metadata to the database.") from exc
        return self._to_domain(orm_row)

    def get_by_id(self, video_id: UUID) -> VideoRecord | None:
        try:
            row = self._session.get(VideoORM, video_id)
        except SQLAlchemyError as exc:
            raise StorageError("Failed to read video metadata from the database.") from exc
        return self._to_domain(row) if row is not None else None

    def list_all(self) -> list[VideoRecord]:
        stmt = select(VideoORM).order_by(VideoORM.created_at.desc())
        try:
            rows = self._session.scalars(stmt).all()
        except SQLAlchemyError as exc:
            raise StorageError("Failed to list videos from the database.") from exc
        return [self._to_domain(row) for row in rows]

    def update_status(self, video_id: UUID, status: VideoStatus) -> VideoRecord | None:
        try:
            row = self._session.get(VideoORM, video_id)
            if row is None:
                return None
            row.status = status.value
            self._session.commit()
            self._session.refresh(row)
        except SQLAlchemyError as exc:
            self._session.rollback()
            raise StorageError("Failed to update video status in the database.") from exc
        return self._to_domain(row)

    def delete(self, video_id: UUID) -> bool:
        try:
            row = self._session.get(VideoORM, video_id)
            if row is None:
                return False
            self._session.execute(
                sql_delete(AnnotationORM).where(AnnotationORM.video_id == video_id)
            )
            self._session.execute(
                sql_delete(FrameAnalysisORM).where(FrameAnalysisORM.video_id == video_id)
            )
            self._session.execute(
                sql_delete(ChatMessageORM).where(ChatMessageORM.video_id == video_id)
            )
            self._session.delete(row)
            self._session.commit()
        except SQLAlchemyError as exc:
            self._session.rollback()
            raise StorageError("Failed to delete video from the database.") from exc
        return True

    @staticmethod
    def _to_domain(row: VideoORM) -> VideoRecord:
        created_at = row.created_at
        if created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=UTC)
        return VideoRecord(
            id=row.id,
            filename=row.filename,
            video_url=row.video_url,
            duration_seconds=row.duration_seconds,
            status=VideoStatus(row.status),
            group_id=row.group_id,
            group_name=row.group_name,
            part_number=row.part_number,
            total_parts=row.total_parts,
            created_at=created_at,
        )
