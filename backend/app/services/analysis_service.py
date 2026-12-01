from __future__ import annotations

import asyncio
import base64
from dataclasses import replace
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID, uuid4

from app.domain.entities import (
    AnnotationRecord,
    DetectedSpecies,
    FrameAnalysisRecord,
    FrameInspectionSummary,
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


def compute_dyadic_fraction(pass_number: int) -> float:
    """Return Van der Corput dyadic offset fraction for progressive scans.

    Pass 1 -> 0.0, Pass 2 -> 0.5, Pass 3 -> 0.25, Pass 4 -> 0.75, Pass 5 -> 0.125...
    """
    n = max(0, pass_number - 1)
    fraction = 0.0
    denom = 1.0
    while n > 0:
        denom *= 2.0
        if n & 1:
            fraction += 1.0 / denom
        n >>= 1
    return fraction


def aggregate_detections_by_species(
    detections: list[DetectedSpecies],
) -> list[DetectedSpecies]:
    """Merge duplicate species entries on the same frame into one counted sighting.

    Individual bounding boxes remain intact in FrameAnalysis.raw_model_output
    while timeline annotations show one clean species chip with summed count.
    """
    grouped: dict[str, dict[str, object]] = {}
    for det in detections:
        label = det.species_label.strip()
        if not label:
            continue
        key = label.lower()
        note = det.notes.strip()
        if key not in grouped:
            grouped[key] = {
                "species_label": label,
                "count": max(1, det.count),
                "notes": [note] if note else [],
                "bboxes": [det.bbox] if det.bbox is not None else [],
            }
            continue
        entry = grouped[key]
        entry["count"] = int(entry["count"]) + max(1, det.count)
        notes_list = entry["notes"]
        assert isinstance(notes_list, list)
        if note and note not in notes_list:
            notes_list.append(note)
        bboxes_list = entry["bboxes"]
        assert isinstance(bboxes_list, list)
        if det.bbox is not None:
            bboxes_list.append(det.bbox)

    merged: list[DetectedSpecies] = []
    for entry in grouped.values():
        notes_list = entry["notes"]
        assert isinstance(notes_list, list)
        bboxes_list = entry["bboxes"]
        assert isinstance(bboxes_list, list)
        combined_notes = "; ".join(notes_list)[:400]
        box_tuple = tuple(bboxes_list)
        merged.append(
            DetectedSpecies(
                species_label=str(entry["species_label"]),
                count=int(entry["count"]),
                notes=combined_notes,
                bbox=box_tuple[0] if box_tuple else None,
                bboxes=box_tuple,
            )
        )
    return merged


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
        replace_existing: bool = False,
    ) -> VideoAnalysisSummary:
        video = self._video_repository.get_by_id(video_id)
        if video is None:
            raise NotFoundError(
                f"Video '{video_id}' was not found.",
                code="video_not_found",
            )

        existing_frames = (
            [] if replace_existing else self._frame_analysis_repository.list_by_video_id(video_id)
        )
        scan_pass = 1 if replace_existing else self._next_scan_pass(existing_frames)
        effective_step = self._effective_step(video.duration_seconds, interval_seconds, max_frames)
        offset_seconds = round(compute_dyadic_fraction(scan_pass) * effective_step, 2)
        exclude_timestamps = [item.timestamp_seconds for item in existing_frames]

        self._video_repository.update_status(video_id, VideoStatus.PROCESSING)

        try:
            video_bytes = await self._storage.download_video(video.video_url)
            suffix = Path(video.filename).suffix.lower() or ".mp4"
            sampled_frames = await self._frame_sampler.sample_frames(
                video_bytes=video_bytes,
                suffix=suffix,
                interval_seconds=interval_seconds,
                max_frames=max_frames,
                offset_seconds=offset_seconds,
                exclude_timestamps=exclude_timestamps,
            )

            analyzed_pairs = await self._analyze_frames_bounded(sampled_frames)
            new_frame_records, new_annotations = self._build_records(
                video_id=video_id,
                analyzed_pairs=analyzed_pairs,
                scan_pass=scan_pass,
                offset_seconds=offset_seconds,
            )

            if replace_existing:
                self._frame_analysis_repository.delete_by_video_id(video_id)
                self._annotation_repository.delete_auto_scan_by_video_id(video_id)

            self._frame_analysis_repository.create_many(new_frame_records)
            if new_annotations:
                self._annotation_repository.create_many(new_annotations)

            updated_video = self._video_repository.update_status(video_id, VideoStatus.READY)
            final_video = updated_video or replace(video, status=VideoStatus.READY)
            playback_url = await self._storage.resolve_playback_url(final_video.video_url)
            all_frames = self._frame_analysis_repository.list_by_video_id(video_id)
            all_annotations = self._annotation_repository.list_by_video_id(video_id)
        except Exception:
            fallback_status = VideoStatus.READY if existing_frames else VideoStatus.FAILED
            self._video_repository.update_status(video_id, fallback_status)
            raise

        active_count = sum(1 for item in all_frames if item.has_marine_life)
        return VideoAnalysisSummary(
            video=replace(final_video, video_url=playback_url),
            frame_analyses=all_frames,
            annotations=all_annotations,
            frames_scanned=len(all_frames),
            new_frames_scanned=len(new_frame_records),
            scan_pass=scan_pass,
            offset_seconds=offset_seconds,
            active_frames_count=active_count,
            empty_frames_count=len(all_frames) - active_count,
        )

    async def inspect_frame(
        self,
        *,
        video_id: UUID,
        timestamp_seconds: float,
        custom_prompt: str | None = None,
    ) -> FrameInspectionSummary:
        video = self._video_repository.get_by_id(video_id)
        if video is None:
            raise NotFoundError(
                f"Video '{video_id}' was not found.",
                code="video_not_found",
            )

        cleaned_prompt = custom_prompt.strip() if custom_prompt else None
        video_bytes = await self._storage.download_video(video.video_url)
        suffix = Path(video.filename).suffix.lower() or ".mp4"
        sampled = await self._frame_sampler.extract_single_frame(
            video_bytes=video_bytes,
            suffix=suffix,
            timestamp_seconds=timestamp_seconds,
        )
        vision_result = await self._vision_analyzer.analyze_frame(
            jpeg_bytes=sampled.jpeg_bytes,
            timestamp_seconds=sampled.timestamp_seconds,
            custom_prompt=cleaned_prompt,
        )

        existing_frames = self._frame_analysis_repository.list_by_video_id(video_id)
        scan_pass = self._next_scan_pass(existing_frames)
        frame_records, new_annotations = self._build_records(
            video_id=video_id,
            analyzed_pairs=[(sampled, vision_result)],
            scan_pass=scan_pass,
            offset_seconds=0.0,
            annotation_source=AnnotationSource.FRAME_INSPECT,
            custom_prompt=cleaned_prompt,
        )
        saved_frame = self._frame_analysis_repository.create_many(frame_records)[0]
        saved_annotations = (
            self._annotation_repository.create_many(new_annotations) if new_annotations else []
        )

        final_video = video
        if video.status != VideoStatus.READY:
            updated = self._video_repository.update_status(video_id, VideoStatus.READY)
            final_video = updated or replace(video, status=VideoStatus.READY)
        playback_url = await self._storage.resolve_playback_url(final_video.video_url)
        all_frames = self._frame_analysis_repository.list_by_video_id(video_id)
        all_annotations = self._annotation_repository.list_by_video_id(video_id)

        return FrameInspectionSummary(
            video=replace(final_video, video_url=playback_url),
            frame_analysis=saved_frame,
            new_annotations=saved_annotations,
            frame_analyses=all_frames,
            annotations=all_annotations,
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
    def _next_scan_pass(existing_frames: list[FrameAnalysisRecord]) -> int:
        if not existing_frames:
            return 1
        max_pass = 1
        for frame in existing_frames:
            raw = frame.raw_model_output or {}
            recorded_pass = raw.get("scan_pass")
            if isinstance(recorded_pass, int) and recorded_pass > max_pass:
                max_pass = recorded_pass
        return max_pass + 1

    @staticmethod
    def _effective_step(
        duration_seconds: float | None,
        interval_seconds: float,
        max_frames: int,
    ) -> float:
        step = max(0.5, interval_seconds)
        if duration_seconds is not None and duration_seconds > 0:
            return max(step, duration_seconds / max(1, max_frames))
        return step

    @staticmethod
    def _build_records(
        *,
        video_id: UUID,
        analyzed_pairs: list[tuple[SampledFrame, VisionFrameResult]],
        scan_pass: int,
        offset_seconds: float,
        annotation_source: AnnotationSource = AnnotationSource.AUTO_SCAN,
        custom_prompt: str | None = None,
    ) -> tuple[list[FrameAnalysisRecord], list[AnnotationRecord]]:
        now = datetime.now(UTC)
        frame_records: list[FrameAnalysisRecord] = []
        annotations: list[AnnotationRecord] = []

        for frame, result in analyzed_pairs:
            frame_id = uuid4()
            trace_output = dict(result.raw_output or {})
            trace_output["scan_pass"] = scan_pass
            trace_output["offset_seconds"] = offset_seconds
            if annotation_source == AnnotationSource.FRAME_INSPECT:
                trace_output["inspection_mode"] = "single_frame"
                if custom_prompt:
                    trace_output["custom_prompt"] = custom_prompt
            trace_output["localized_detections"] = [
                {
                    "species_label": det.species_label,
                    "count": det.count,
                    "notes": det.notes,
                    "bbox": list(det.bbox) if det.bbox is not None else None,
                }
                for det in result.detections
                if det.bbox is not None
            ]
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
            for detection in aggregate_detections_by_species(result.detections):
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
                        bbox=detection.bbox,
                        bboxes=detection.bboxes,
                        status=AnnotationStatus.PREDICTED,
                        source=annotation_source,
                        updated_at=now,
                    )
                )

        return frame_records, annotations
