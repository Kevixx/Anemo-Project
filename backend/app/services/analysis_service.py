from __future__ import annotations

import asyncio
import base64
from dataclasses import replace
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID, uuid4

from app.domain.entities import (
    AnnotationRecord,
    FrameAnalysisRecord,
    SampledFrame,
    VideoAnalysisSummary,
    VisionFrameResult,
)
from app.domain.enums import AnnotationSource, AnnotationStatus, VideoStatus
from app.domain.interfaces import (
    AnnotationRepository,
    FrameAnalysisRepository,
    FrameSampler,
    FrameVisionAnalyzer,
    VideoRepository,
    VideoStorage,
)
from app.exceptions import NotFoundError


class AnalysisService:
    def __init__(
        self,
        *,
        video_repository: VideoRepository,
        frame_analysis_repository: FrameAnalysisRepository,
        annotation_repository: AnnotationRepository,
        storage: VideoStorage,
        frame_sampler: FrameSampler,
        vision_analyzer: FrameVisionAnalyzer,
        max_concurrency: int = 3,
    ) -> None:
        self._video_repository = video_repository
        self._frame_analysis_repository = frame_analysis_repository
        self._annotation_repository = annotation_repository
        self._storage = storage
        self._frame_sampler = frame_sampler
        self._vision_analyzer = vision_analyzer
        self._max_concurrency = max(1, max_concurrency)

    async def analyze_video(
        self,
        *,
        video_id: UUID,
        interval_seconds: float = 2.0,
        max_frames: int = 8,
    ) -> VideoAnalysisSummary:
        video = self._video_repository.get_by_id(video_id)
        if video is None:
            raise NotFoundError(
                f"Video '{video_id}' was not found.",
                code="video_not_found",
            )

        self._video_repository.update_status(video_id, VideoStatus.PROCESSING)

        try:
            video_bytes = await self._storage.download_video(video.video_url)
            suffix = Path(video.filename).suffix.lower() or ".mp4"
            sampled_frames = await self._frame_sampler.sample_frames(
                video_bytes=video_bytes,
                suffix=suffix,
                interval_seconds=interval_seconds,
                max_frames=max_frames,
            )

            analyzed_pairs = await self._analyze_frames_bounded(sampled_frames)
            frame_records, predicted_annotations = self._build_records(video_id, analyzed_pairs)

            self._frame_analysis_repository.delete_by_video_id(video_id)
            self._annotation_repository.delete_auto_scan_by_video_id(video_id)

            saved_frames = self._frame_analysis_repository.create_many(frame_records)
            if predicted_annotations:
                self._annotation_repository.create_many(predicted_annotations)

            updated_video = self._video_repository.update_status(video_id, VideoStatus.READY)
            final_video = updated_video or replace(video, status=VideoStatus.READY)
            playback_url = await self._storage.resolve_playback_url(final_video.video_url)
            all_annotations = self._annotation_repository.list_by_video_id(video_id)
        except Exception:
            self._video_repository.update_status(video_id, VideoStatus.FAILED)
            raise

        active_count = sum(1 for item in saved_frames if item.has_marine_life)
        return VideoAnalysisSummary(
            video=replace(final_video, video_url=playback_url),
            frame_analyses=saved_frames,
            annotations=all_annotations,
            frames_scanned=len(saved_frames),
            active_frames_count=active_count,
            empty_frames_count=len(saved_frames) - active_count,
        )

    async def _analyze_frames_bounded(
        self,
        frames: list[SampledFrame],
    ) -> list[tuple[SampledFrame, VisionFrameResult]]:
        semaphore = asyncio.Semaphore(self._max_concurrency)

        async def _run_one(frame: SampledFrame) -> tuple[SampledFrame, VisionFrameResult]:
            async with semaphore:
                result = await self._vision_analyzer.analyze_frame(
                    jpeg_bytes=frame.jpeg_bytes,
                    timestamp_seconds=frame.timestamp_seconds,
                )
                return frame, result

        return list(await asyncio.gather(*(_run_one(frame) for frame in frames)))

    @staticmethod
    def _build_records(
        video_id: UUID,
        analyzed_pairs: list[tuple[SampledFrame, VisionFrameResult]],
    ) -> tuple[list[FrameAnalysisRecord], list[AnnotationRecord]]:
        now = datetime.now(UTC)
        frame_records: list[FrameAnalysisRecord] = []
        annotations: list[AnnotationRecord] = []

        for frame, result in analyzed_pairs:
            frame_id = uuid4()
            trace_output = dict(result.raw_output or {})
            if frame.jpeg_bytes and "frame_preview_data_url" not in trace_output:
                b64_preview = base64.b64encode(frame.jpeg_bytes).decode("ascii")
                trace_output["frame_preview_data_url"] = f"data:image/jpeg;base64,{b64_preview}"
            frame_records.append(
                FrameAnalysisRecord(
                    id=frame_id,
                    video_id=video_id,
                    timestamp_seconds=frame.timestamp_seconds,
                    thumbnail_url=None,
                    has_marine_life=result.has_marine_life,
                    summary=result.summary,
                    raw_model_output=trace_output,
                    created_at=now,
                )
            )
            for detection in result.detections:
                annotations.append(
                    AnnotationRecord(
                        id=uuid4(),
                        video_id=video_id,
                        frame_analysis_id=frame_id,
                        timestamp_seconds=frame.timestamp_seconds,
                        end_timestamp_seconds=None,
                        species_label=detection.species_label,
                        count=detection.count,
                        notes=detection.notes,
                        status=AnnotationStatus.PREDICTED,
                        source=AnnotationSource.AUTO_SCAN,
                        updated_at=now,
                    )
                )

        return frame_records, annotations
