from __future__ import annotations

from pydantic import BaseModel, Field

from app.domain.entities import FrameInspectionSummary, VideoAnalysisSummary
from app.schemas.video import AnnotationResponse, FrameAnalysisResponse, VideoResponse


class AnalyzeVideoRequest(BaseModel):
    interval_seconds: float = Field(default=2.0, ge=0.5, le=30.0)
    max_frames: int = Field(default=8, ge=1, le=20)
    replace_existing: bool = False


class InspectFrameRequest(BaseModel):
    timestamp_seconds: float = Field(ge=0.0)
    prompt: str | None = Field(default=None, max_length=500)


class InspectFrameResponse(BaseModel):
    video: VideoResponse
    frame_analysis: FrameAnalysisResponse
    new_annotations: list[AnnotationResponse]
    frame_analyses: list[FrameAnalysisResponse]
    annotations: list[AnnotationResponse]

    @classmethod
    def from_summary(cls, summary: FrameInspectionSummary) -> InspectFrameResponse:
        return cls(
            video=VideoResponse.from_record(summary.video),
            frame_analysis=FrameAnalysisResponse.from_record(summary.frame_analysis),
            new_annotations=[
                AnnotationResponse.from_record(item) for item in summary.new_annotations
            ],
            frame_analyses=[
                FrameAnalysisResponse.from_record(item) for item in summary.frame_analyses
            ],
            annotations=[AnnotationResponse.from_record(item) for item in summary.annotations],
        )


class AnalyzeVideoResponse(BaseModel):
    video: VideoResponse
    frame_analyses: list[FrameAnalysisResponse]
    annotations: list[AnnotationResponse]
    frames_scanned: int
    new_frames_scanned: int
    scan_pass: int
    offset_seconds: float
    active_frames_count: int
    empty_frames_count: int

    @classmethod
    def from_summary(cls, summary: VideoAnalysisSummary) -> AnalyzeVideoResponse:
        return cls(
            video=VideoResponse.from_record(summary.video),
            frame_analyses=[
                FrameAnalysisResponse.from_record(item) for item in summary.frame_analyses
            ],
            annotations=[AnnotationResponse.from_record(item) for item in summary.annotations],
            frames_scanned=summary.frames_scanned,
            new_frames_scanned=summary.new_frames_scanned,
            scan_pass=summary.scan_pass,
            offset_seconds=summary.offset_seconds,
            active_frames_count=summary.active_frames_count,
            empty_frames_count=summary.empty_frames_count,
        )
