from __future__ import annotations

import asyncio
from datetime import UTC, datetime
from uuid import uuid4

import pytest

from app.domain.entities import (
    AnnotationRecord,
    DetectedSpecies,
    SampledFrame,
    VideoRecord,
    VisionFrameResult,
)
from app.domain.enums import AnnotationSource, AnnotationStatus, VideoStatus
from app.exceptions import MLInferenceError, NotFoundError
from app.infrastructure.video.frame_sampler import FfmpegFrameSampler
from app.services.analysis_service import (
    AnalysisService,
    aggregate_detections_by_species,
    compute_dyadic_fraction,
)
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
    FakeFrameSampler,
]:
    video_repo = InMemoryVideoRepository()
    frame_repo = InMemoryFrameAnalysisRepository()
    ann_repo = InMemoryAnnotationRepository()
    storage = InMemoryVideoStorage()
    sampler = FakeFrameSampler([0.0, 2.0, 4.0])
    service = AnalysisService(
        video_repository=video_repo,
        frame_analysis_repository=frame_repo,
        annotation_repository=ann_repo,
        storage=storage,
        frame_sampler=sampler,
        vision_analyzer=FakeVisionAnalyzer(should_fail=vision_fails),
        max_concurrency=2,
    )
    return service, video_repo, frame_repo, ann_repo, storage, sampler


def test_dyadic_fraction_bisects_gaps_progressively() -> None:
    assert compute_dyadic_fraction(1) == 0.0
    assert compute_dyadic_fraction(2) == 0.5
    assert compute_dyadic_fraction(3) == 0.25
    assert compute_dyadic_fraction(4) == 0.75
    assert compute_dyadic_fraction(5) == 0.125


def test_sampler_fills_widest_unscanned_gaps_after_switching_step_sizes() -> None:
    # Pass 1 (2s): 0, 2, 4, 6; Pass 2 (1s, +0.5s): 0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5
    already_scanned = [0.0, 0.5, 1.5, 2.0, 2.5, 3.5, 4.0, 4.5, 5.5, 6.0, 6.5, 7.5]
    # Pass 3 (2s, +0.5s) collides on [0.5, 2.5, 4.5, 6.5] -> should auto-fill [1.0, 3.0, 5.0, 7.0]
    next_batch = FfmpegFrameSampler._build_timestamps(
        duration=8.0,
        interval_seconds=2.0,
        max_frames=4,
        offset_seconds=0.5,
        exclude_timestamps=already_scanned,
    )
    assert next_batch == [1.0, 3.0, 5.0, 7.0]


def test_progressive_rescan_accumulates_interleaved_passes_and_preserves_manual_markers() -> None:
    service, video_repo, frame_repo, ann_repo, storage, sampler = _setup_service()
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

    # Pass 1: offset 0.0s -> [0.0, 2.0, 4.0]
    pass1 = asyncio.run(service.analyze_video(video_id=video_id, interval_seconds=2.0))
    assert pass1.video.status == VideoStatus.READY
    assert pass1.scan_pass == 1
    assert pass1.offset_seconds == 0.0
    assert pass1.new_frames_scanned == 3
    assert pass1.frames_scanned == 3
    assert pass1.active_frames_count == 2
    assert pass1.empty_frames_count == 1
    assert len(pass1.annotations) == 5

    # Pass 2: offset +1.0s -> [1.0, 3.0, 5.0], accumulated with Pass 1 (6 frames total!)
    pass2 = asyncio.run(service.analyze_video(video_id=video_id, interval_seconds=2.0))
    assert pass2.scan_pass == 2
    assert pass2.offset_seconds == 1.0
    assert pass2.new_frames_scanned == 3
    assert pass2.frames_scanned == 6
    assert sampler.received_offsets == [0.0, 1.0]
    timestamps = [f.timestamp_seconds for f in frame_repo.list_by_video_id(video_id)]
    assert timestamps == [0.0, 1.0, 2.0, 3.0, 4.0, 5.0]
    assert any(ann.id == manual_marker.id for ann in pass2.annotations)

    # Explicit replace_existing=True resets to Pass 1 while still keeping manual marker
    fresh = asyncio.run(
        service.analyze_video(video_id=video_id, interval_seconds=2.0, replace_existing=True)
    )
    assert fresh.scan_pass == 1
    assert fresh.frames_scanned == 3
    assert any(ann.id == manual_marker.id for ann in fresh.annotations)


def test_analyze_video_marks_failed_on_ml_error() -> None:
    service, video_repo, _, _, storage, _ = _setup_service(vision_fails=True)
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
    service, _, _, _, _, _ = _setup_service()
    with pytest.raises(NotFoundError):
        asyncio.run(service.analyze_video(video_id=uuid4()))


def test_duplicate_species_aggregate_counts_while_keeping_individual_bboxes() -> None:
    detections = [
        DetectedSpecies(
            species_label="Octopus",
            count=1,
            notes="Center rock",
            bbox=(0.3, 0.4, 0.5, 0.7),
        ),
        DetectedSpecies(
            species_label="fish",
            count=1,
            notes="Top left",
            bbox=(0.1, 0.1, 0.2, 0.2),
        ),
        DetectedSpecies(
            species_label="Fish",
            count=1,
            notes="Top right",
            bbox=(0.7, 0.1, 0.8, 0.2),
        ),
        DetectedSpecies(
            species_label="fish",
            count=1,
            notes="Top right",
            bbox=(0.6, 0.2, 0.7, 0.3),
        ),
    ]
    merged = aggregate_detections_by_species(detections)
    assert len(merged) == 2
    assert merged[0].species_label == "Octopus"
    assert merged[0].count == 1
    assert merged[1].species_label == "fish"
    assert merged[1].count == 3
    assert merged[1].notes == "Top left; Top right"

    frames, annotations = AnalysisService._build_records(
        video_id=uuid4(),
        analyzed_pairs=[
            (
                SampledFrame(timestamp_seconds=2.0, jpeg_bytes=b"\xff\xd8\xff"),
                VisionFrameResult(
                    has_marine_life=True,
                    summary="Octopus with three fish.",
                    detections=detections,
                    raw_output={},
                ),
            )
        ],
        scan_pass=1,
        offset_seconds=0.0,
    )
    assert len(frames) == 1
    assert len(frames[0].raw_model_output["localized_detections"]) == 4  # type: ignore[index]
    assert len(annotations) == 2
    assert {(ann.species_label, ann.count) for ann in annotations} == {
        ("Octopus", 1),
        ("fish", 3),
    }
    fish_ann = next(ann for ann in annotations if ann.species_label == "fish")
    assert len(fish_ann.bboxes) == 3
