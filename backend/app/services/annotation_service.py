from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID, uuid4

from app.domain.entities import AnnotationRecord
from app.domain.enums import AnnotationSource, AnnotationStatus
from app.domain.interfaces import AnnotationRepository, VideoRepository
from app.exceptions import DomainError, NotFoundError


class AnnotationService:
    def __init__(
        self,
        *,
        video_repository: VideoRepository,
        annotation_repository: AnnotationRepository,
    ) -> None:
        self._video_repository = video_repository
        self._annotation_repository = annotation_repository

    def create_biologist_annotation(
        self,
        *,
        video_id: UUID,
        timestamp_seconds: float,
        end_timestamp_seconds: float | None,
        species_label: str,
        count: int,
        notes: str,
        bbox: tuple[float, float, float, float] | None = None,
        frame_analysis_id: UUID | None = None,
    ) -> AnnotationRecord:
        self._ensure_video_exists(video_id)
        record = self._build_biologist_record(
            video_id=video_id,
            frame_analysis_id=frame_analysis_id,
            timestamp_seconds=timestamp_seconds,
            end_timestamp_seconds=end_timestamp_seconds,
            species_label=species_label,
            count=count,
            notes=notes,
            bbox=bbox,
            now=datetime.now(UTC),
        )
        return self._annotation_repository.create(record)

    def create_biologist_annotations_batch(
        self,
        *,
        video_id: UUID,
        timestamp_seconds: float,
        end_timestamp_seconds: float | None,
        notes: str,
        sightings: list[tuple[str, int, tuple[float, float, float, float] | None]],
        frame_analysis_id: UUID | None = None,
    ) -> list[AnnotationRecord]:
        self._ensure_video_exists(video_id)
        now = datetime.now(UTC)
        records = [
            self._build_biologist_record(
                video_id=video_id,
                frame_analysis_id=frame_analysis_id,
                timestamp_seconds=timestamp_seconds,
                end_timestamp_seconds=end_timestamp_seconds,
                species_label=species_label,
                count=count,
                notes=notes,
                bbox=bbox,
                now=now,
            )
            for species_label, count, bbox in sightings
        ]
        return self._annotation_repository.create_many(records)

    def update_annotation(
        self,
        *,
        annotation_id: UUID,
        timestamp_seconds: float | None = None,
        end_timestamp_seconds: float | None = None,
        clear_end_timestamp: bool = False,
        species_label: str | None = None,
        count: int | None = None,
        notes: str | None = None,
        status: AnnotationStatus | None = None,
        bbox: tuple[float, float, float, float] | None = None,
        clear_bbox: bool = False,
    ) -> AnnotationRecord:
        existing = self._annotation_repository.get_by_id(annotation_id)
        if existing is None:
            raise NotFoundError(
                f"Annotation '{annotation_id}' was not found.",
                code="annotation_not_found",
            )

        next_start = (
            round(timestamp_seconds, 2)
            if timestamp_seconds is not None
            else existing.timestamp_seconds
        )
        if clear_end_timestamp:
            next_end = None
        elif end_timestamp_seconds is not None:
            if end_timestamp_seconds < next_start:
                raise DomainError(
                    "Segment end time must be greater than or equal to start time.",
                    code="invalid_time_range",
                )
            next_end = (
                round(end_timestamp_seconds, 2)
                if end_timestamp_seconds > next_start
                else None
            )
        else:
            next_end = (
                existing.end_timestamp_seconds
                if existing.end_timestamp_seconds is not None
                and existing.end_timestamp_seconds > next_start
                else None
            )

        next_bbox = None if clear_bbox else (bbox if bbox is not None else existing.bbox)

        updated = AnnotationRecord(
            id=existing.id,
            video_id=existing.video_id,
            frame_analysis_id=existing.frame_analysis_id,
            timestamp_seconds=next_start,
            end_timestamp_seconds=next_end,
            species_label=(
                species_label.strip() if species_label is not None else existing.species_label
            ),
            count=count if count is not None else existing.count,
            notes=notes.strip() if notes is not None else existing.notes,
            bbox=next_bbox,
            status=status if status is not None else existing.status,
            source=existing.source,
            updated_at=datetime.now(UTC),
        )
        return self._annotation_repository.update(updated)

    def delete_annotation(self, annotation_id: UUID) -> None:
        deleted = self._annotation_repository.delete(annotation_id)
        if not deleted:
            raise NotFoundError(
                f"Annotation '{annotation_id}' was not found.",
                code="annotation_not_found",
            )

    def _ensure_video_exists(self, video_id: UUID) -> None:
        if self._video_repository.get_by_id(video_id) is None:
            raise NotFoundError(
                f"Video '{video_id}' was not found.",
                code="video_not_found",
            )

    @staticmethod
    def _build_biologist_record(
        *,
        video_id: UUID,
        frame_analysis_id: UUID | None,
        timestamp_seconds: float,
        end_timestamp_seconds: float | None,
        species_label: str,
        count: int,
        notes: str,
        bbox: tuple[float, float, float, float] | None,
        now: datetime,
    ) -> AnnotationRecord:
        start = round(timestamp_seconds, 2)
        end = (
            round(end_timestamp_seconds, 2)
            if end_timestamp_seconds is not None and end_timestamp_seconds > start
            else None
        )
        return AnnotationRecord(
            id=uuid4(),
            video_id=video_id,
            frame_analysis_id=frame_analysis_id,
            timestamp_seconds=start,
            end_timestamp_seconds=end,
            species_label=species_label.strip(),
            count=count,
            notes=notes.strip(),
            bbox=bbox,
            status=AnnotationStatus.VERIFIED,
            source=AnnotationSource.BIOLOGIST,
            updated_at=now,
        )
