from __future__ import annotations

from pydantic import BaseModel, Field

from app.domain.entities import VideoAnalysisSummary
from app.schemas.video import AnnotationResponse, FrameAnalysisResponse, VideoResponse


class AnalyzeVideoRequest(BaseModel):
    interval_seconds: float = Field(default=2.0, ge=0.5, le=30.0)
    max_frames: int = Field(default=8, ge=1, le=20)


class AnalyzeVideoResponse(BaseModel):
    video: VideoResponse
    frame_analyses: list[FrameAnalysisResponse]
    annotations: list[AnnotationResponse]
    frames_scanned: int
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
            active_frames_count=summary.active_frames_count,
            empty_frames_count=summary.empty_frames_count,
        )
