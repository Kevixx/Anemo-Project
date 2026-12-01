from __future__ import annotations

import asyncio
from datetime import UTC, datetime
from uuid import uuid4

import pytest

from app.domain.entities import AnnotationRecord, VideoRecord
from app.domain.enums import AnnotationSource, AnnotationStatus, VideoStatus
from app.exceptions import MLInferenceError, NotFoundError
from app.services.analysis_service import AnalysisService
from tests.fakes import (
    FakeFrameSampler,
    FakeVisionAnalyzer,
    InMemoryAnnotationRepository,
    InMemoryFrameAnalysisRepository,
    InMemoryVideoRepository,
    InMemoryVideoStorage,
)


def _setup_service(
    *,
    vision_fails: bool = False,
) -> tuple[
    AnalysisService,
    InMemoryVideoRepository,
    InMemoryFrameAnalysisRepository,
    InMemoryAnnotationRepository,
    InMemoryVideoStorage,
]:
    video_repo = InMemoryVideoRepository()
    frame_repo = InMemoryFrameAnalysisRepository()
    ann_repo = InMemoryAnnotationRepository()
    storage = InMemoryVideoStorage()
    service = AnalysisService(
        video_repository=video_repo,
        frame_analysis_repository=frame_repo,
        annotation_repository=ann_repo,
        storage=storage,
        frame_sampler=FakeFrameSampler([0.0, 2.0, 4.0]),
        vision_analyzer=FakeVisionAnalyzer(should_fail=vision_fails),
        max_concurrency=2,
    )
    return service, video_repo, frame_repo, ann_repo, storage


def test_analyze_video_saves_frames_and_preserves_biologist_markers() -> None:
    service, video_repo, frame_repo, ann_repo, storage = _setup_service()
    video_id = uuid4()
    storage.stored_objects[f"{video_id}.mp4"] = b"fake-mp4"
    video_repo.create(
        VideoRecord(
            id=video_id,
            filename="harbour-01.mp4",
            video_url=f"{video_id}.mp4",
            duration_seconds=8.0,
            status=VideoStatus.UPLOADED,
            created_at=datetime.now(UTC),
        )
    )
    manual_marker = ann_repo.create(
        AnnotationRecord(
            id=uuid4(),
            video_id=video_id,
            frame_analysis_id=None,
            timestamp_seconds=1.5,
            end_timestamp_seconds=3.5,
            species_label="Biologist Octopus",
            count=1,
            notes="Pinned manually",
            status=AnnotationStatus.VERIFIED,
            source=AnnotationSource.BIOLOGIST,
            updated_at=datetime.now(UTC),
        )
    )

    summary = asyncio.run(service.analyze_video(video_id=video_id, interval_seconds=2.0))

    assert summary.video.status == VideoStatus.READY
    assert summary.frames_scanned == 3
    assert summary.active_frames_count == 2
    assert summary.empty_frames_count == 1
    assert len(frame_repo.list_by_video_id(video_id)) == 3
    # 2 active frames * 2 species + 1 preserved biologist marker = 5 total annotations
    assert len(summary.annotations) == 5
    assert any(ann.id == manual_marker.id for ann in summary.annotations)

    # Re-scanning replaces old auto_scan predictions without duplicating or deleting manual marker
    rescan = asyncio.run(service.analyze_video(video_id=video_id, interval_seconds=2.0))
    assert len(rescan.annotations) == 5
    assert any(ann.id == manual_marker.id for ann in rescan.annotations)


def test_analyze_video_marks_failed_on_ml_error() -> None:
    service, video_repo, _, _, storage = _setup_service(vision_fails=True)
    video_id = uuid4()
    storage.stored_objects[f"{video_id}.mp4"] = b"fake-mp4"
    video_repo.create(
        VideoRecord(
            id=video_id,
            filename="turbid-01.mp4",
            video_url=f"{video_id}.mp4",
            duration_seconds=8.0,
            status=VideoStatus.UPLOADED,
            created_at=datetime.now(UTC),
        )
    )

    with pytest.raises(MLInferenceError):
        asyncio.run(service.analyze_video(video_id=video_id))

    stored = video_repo.get_by_id(video_id)
    assert stored is not None
    assert stored.status == VideoStatus.FAILED


def test_analyze_unknown_video_raises_not_found() -> None:
    service, _, _, _, _ = _setup_service()
    with pytest.raises(NotFoundError):
        asyncio.run(service.analyze_video(video_id=uuid4()))
