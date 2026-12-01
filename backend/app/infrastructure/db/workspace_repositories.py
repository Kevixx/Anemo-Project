from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import delete as sql_delete
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.domain.entities import AnnotationRecord, ChatMessageRecord, FrameAnalysisRecord
from app.domain.enums import AnnotationSource, AnnotationStatus, ChatRole
from app.exceptions import StorageError
from app.infrastructure.db.models import AnnotationORM, ChatMessageORM, FrameAnalysisORM


def _ensure_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt


class SqlAlchemyFrameAnalysisRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def create_many(self, records: list[FrameAnalysisRecord]) -> list[FrameAnalysisRecord]:
        orm_rows = [
            FrameAnalysisORM(
                id=record.id,
                video_id=record.video_id,
                timestamp_seconds=record.timestamp_seconds,
                thumbnail_url=record.thumbnail_url,
                has_marine_life=record.has_marine_life,
                summary=record.summary,
                raw_model_output=record.raw_model_output,
                created_at=record.created_at,
            )
            for record in records
        ]
        try:
            self._session.add_all(orm_rows)
            self._session.commit()
            for row in orm_rows:
                self._session.refresh(row)
        except SQLAlchemyError as exc:
            self._session.rollback()
            raise StorageError("Failed to save frame analyses to the database.") from exc
        return [self._to_domain(row) for row in orm_rows]

    def list_by_video_id(self, video_id: UUID) -> list[FrameAnalysisRecord]:
        stmt = (
            select(FrameAnalysisORM)
            .where(FrameAnalysisORM.video_id == video_id)
            .order_by(FrameAnalysisORM.timestamp_seconds.asc())
        )
        try:
            rows = self._session.scalars(stmt).all()
        except SQLAlchemyError as exc:
            raise StorageError("Failed to load frame analyses from the database.") from exc
        return [self._to_domain(row) for row in rows]

    def delete_by_video_id(self, video_id: UUID) -> None:
        try:
            self._session.execute(
                sql_delete(FrameAnalysisORM).where(FrameAnalysisORM.video_id == video_id)
            )
            self._session.commit()
        except SQLAlchemyError as exc:
            self._session.rollback()
            raise StorageError("Failed to clear previous frame analyses.") from exc

    @staticmethod
    def _to_domain(row: FrameAnalysisORM) -> FrameAnalysisRecord:
        return FrameAnalysisRecord(
            id=row.id,
            video_id=row.video_id,
            timestamp_seconds=row.timestamp_seconds,
            thumbnail_url=row.thumbnail_url,
            has_marine_life=row.has_marine_life,
            summary=row.summary,
            raw_model_output=row.raw_model_output,
            created_at=_ensure_utc(row.created_at),
        )


class SqlAlchemyAnnotationRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def create(self, record: AnnotationRecord) -> AnnotationRecord:
        orm_row = AnnotationORM(
            id=record.id,
            video_id=record.video_id,
            frame_analysis_id=record.frame_analysis_id,
            timestamp_seconds=record.timestamp_seconds,
            end_timestamp_seconds=record.end_timestamp_seconds,
            species_label=record.species_label,
            count=record.count,
            notes=record.notes,
            bbox=list(record.bbox) if record.bbox is not None else None,
            bboxes=[list(b) for b in record.bboxes] if record.bboxes else None,
            status=record.status.value,
            source=record.source.value,
            updated_at=record.updated_at,
        )
        try:
            self._session.add(orm_row)
            self._session.commit()
            self._session.refresh(orm_row)
        except SQLAlchemyError as exc:
            self._session.rollback()
            raise StorageError("Failed to save annotation to the database.") from exc
        return self._to_domain(orm_row)

    def create_many(self, records: list[AnnotationRecord]) -> list[AnnotationRecord]:
        orm_rows = [
            AnnotationORM(
                id=record.id,
                video_id=record.video_id,
                frame_analysis_id=record.frame_analysis_id,
                timestamp_seconds=record.timestamp_seconds,
                end_timestamp_seconds=record.end_timestamp_seconds,
                species_label=record.species_label,
                count=record.count,
                notes=record.notes,
                bbox=list(record.bbox) if record.bbox is not None else None,
                bboxes=[list(b) for b in record.bboxes] if record.bboxes else None,
                status=record.status.value,
                source=record.source.value,
                updated_at=record.updated_at,
            )
            for record in records
        ]
        try:
            self._session.add_all(orm_rows)
            self._session.commit()
            for row in orm_rows:
                self._session.refresh(row)
        except SQLAlchemyError as exc:
            self._session.rollback()
            raise StorageError("Failed to save annotations to the database.") from exc
        return [self._to_domain(row) for row in orm_rows]

    def get_by_id(self, annotation_id: UUID) -> AnnotationRecord | None:
        try:
            row = self._session.get(AnnotationORM, annotation_id)
        except SQLAlchemyError as exc:
            raise StorageError("Failed to read annotation from the database.") from exc
        return self._to_domain(row) if row is not None else None

    def update(self, record: AnnotationRecord) -> AnnotationRecord:
        try:
            row = self._session.get(AnnotationORM, record.id)
            if row is None:
                raise StorageError("Annotation disappeared during update.")
            row.timestamp_seconds = record.timestamp_seconds
            row.end_timestamp_seconds = record.end_timestamp_seconds
            row.species_label = record.species_label
            row.count = record.count
            row.notes = record.notes
            row.bbox = list(record.bbox) if record.bbox is not None else None
            row.bboxes = [list(b) for b in record.bboxes] if record.bboxes else None
            row.status = record.status.value
            row.updated_at = record.updated_at
            self._session.commit()
            self._session.refresh(row)
        except SQLAlchemyError as exc:
            self._session.rollback()
            raise StorageError("Failed to update annotation in the database.") from exc
        return self._to_domain(row)

    def list_by_video_id(self, video_id: UUID) -> list[AnnotationRecord]:
        stmt = (
            select(AnnotationORM)
            .where(AnnotationORM.video_id == video_id)
            .order_by(AnnotationORM.timestamp_seconds.asc(), AnnotationORM.updated_at.asc())
        )
        try:
            rows = self._session.scalars(stmt).all()
        except SQLAlchemyError as exc:
            raise StorageError("Failed to load annotations from the database.") from exc
        return [self._to_domain(row) for row in rows]

    def delete(self, annotation_id: UUID) -> bool:
        try:
            row = self._session.get(AnnotationORM, annotation_id)
            if row is None:
                return False
            self._session.delete(row)
            self._session.commit()
        except SQLAlchemyError as exc:
            self._session.rollback()
            raise StorageError("Failed to delete annotation from the database.") from exc
        return True

    def delete_auto_scan_by_video_id(self, video_id: UUID) -> None:
        try:
            self._session.execute(
                sql_delete(AnnotationORM).where(
                    AnnotationORM.video_id == video_id,
                    AnnotationORM.source == AnnotationSource.AUTO_SCAN.value,
                )
            )
            self._session.commit()
        except SQLAlchemyError as exc:
            self._session.rollback()
            raise StorageError("Failed to clear previous auto-scan annotations.") from exc

    @staticmethod
    def _to_domain(row: AnnotationORM) -> AnnotationRecord:
        parsed_bboxes: list[tuple[float, float, float, float]] = []
        if isinstance(row.bboxes, list):
            for entry in row.bboxes:
                if isinstance(entry, list) and len(entry) == 4:
                    parsed_bboxes.append(
                        (float(entry[0]), float(entry[1]), float(entry[2]), float(entry[3]))
                    )
        raw_bbox = row.bbox
        parsed_bbox: tuple[float, float, float, float] | None = None
        if isinstance(raw_bbox, list) and len(raw_bbox) == 4:
            parsed_bbox = (
                float(raw_bbox[0]),
                float(raw_bbox[1]),
                float(raw_bbox[2]),
                float(raw_bbox[3]),
            )
        if not parsed_bboxes and parsed_bbox is not None:
            parsed_bboxes = [parsed_bbox]
        if parsed_bbox is None and parsed_bboxes:
            parsed_bbox = parsed_bboxes[0]
        return AnnotationRecord(
            id=row.id,
            video_id=row.video_id,
            frame_analysis_id=row.frame_analysis_id,
            timestamp_seconds=row.timestamp_seconds,
            end_timestamp_seconds=row.end_timestamp_seconds,
            species_label=row.species_label,
            count=row.count,
            notes=row.notes,
            bbox=parsed_bbox,
            bboxes=tuple(parsed_bboxes),
            status=AnnotationStatus(row.status),
            source=AnnotationSource(row.source),
            updated_at=_ensure_utc(row.updated_at),
        )


class SqlAlchemyChatMessageRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def create(self, record: ChatMessageRecord) -> ChatMessageRecord:
        orm_row = ChatMessageORM(
            id=record.id,
            video_id=record.video_id,
            role=record.role.value,
            content=record.content,
            cited_timestamps=list(record.cited_timestamps),
            created_at=record.created_at,
        )
        try:
            self._session.add(orm_row)
            self._session.commit()
            self._session.refresh(orm_row)
        except SQLAlchemyError as exc:
            self._session.rollback()
            raise StorageError("Failed to save chat message to the database.") from exc
        return ChatMessageRecord(
            id=orm_row.id,
            video_id=orm_row.video_id,
            role=ChatRole(orm_row.role),
            content=orm_row.content,
            cited_timestamps=[float(ts) for ts in (orm_row.cited_timestamps or [])],
            created_at=_ensure_utc(orm_row.created_at),
        )

    def list_by_video_id(self, video_id: UUID) -> list[ChatMessageRecord]:
        stmt = (
            select(ChatMessageORM)
            .where(ChatMessageORM.video_id == video_id)
            .order_by(ChatMessageORM.created_at.asc())
        )
        try:
            rows = self._session.scalars(stmt).all()
        except SQLAlchemyError as exc:
            raise StorageError("Failed to load chat history from the database.") from exc
        return [
            ChatMessageRecord(
                id=row.id,
                video_id=row.video_id,
                role=ChatRole(row.role),
                content=row.content,
                cited_timestamps=[float(ts) for ts in (row.cited_timestamps or [])],
                created_at=_ensure_utc(row.created_at),
            )
            for row in rows
        ]
