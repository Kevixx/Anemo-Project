from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, UploadFile, status

from app.api.deps import (
    get_analysis_service,
    get_annotation_service,
    get_chat_service,
    get_current_user,
    get_video_service,
)
from app.config import Settings, get_settings
from app.domain.entities import VideoUploadPayload
from app.exceptions import PayloadTooLargeError
from app.schemas.analysis import (
    AnalyzeVideoRequest,
    AnalyzeVideoResponse,
    InspectFrameRequest,
    InspectFrameResponse,
)
from app.schemas.chat import ChatAskRequest, ChatAskResponse
from app.schemas.video import (
    AnnotationBatchCreateRequest,
    AnnotationCreateRequest,
    AnnotationResponse,
    ChatMessageResponse,
    VideoResponse,
    VideoWorkspaceResponse,
)
from app.services.analysis_service import AnalysisService
from app.services.annotation_service import AnnotationService
from app.services.chat_service import ChatService
from app.services.video_service import VideoService

router = APIRouter(
    prefix="/videos",
    tags=["videos"],
    dependencies=[Depends(get_current_user)],
)

CHUNK_SIZE_BYTES = 1024 * 1024


async def _read_bounded_upload(upload: UploadFile, max_bytes: int) -> bytes:
    buffer = bytearray()
    while chunk := await upload.read(CHUNK_SIZE_BYTES):
        buffer.extend(chunk)
        if len(buffer) > max_bytes:
            max_mb = max_bytes // (1024 * 1024)
            raise PayloadTooLargeError(
                f"Video exceeds the maximum upload size of {max_mb} MB."
            )
    return bytes(buffer)


@router.post("", response_model=VideoResponse, status_code=status.HTTP_201_CREATED)
async def upload_video(
    file: Annotated[UploadFile, File(...)],
    service: Annotated[VideoService, Depends(get_video_service)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> VideoResponse:
    try:
        content = await _read_bounded_upload(file, settings.max_upload_size_bytes)
    finally:
        await file.close()

    payload = VideoUploadPayload(
        filename=file.filename or "",
        content_type=file.content_type or "",
        content=content,
    )
    record = await service.upload_video(payload)
    return VideoResponse.from_record(record)


@router.get("", response_model=list[VideoResponse])
def list_videos(
    service: Annotated[VideoService, Depends(get_video_service)],
) -> list[VideoResponse]:
    return [VideoResponse.from_record(record) for record in service.list_videos()]


@router.get("/{video_id}", response_model=VideoWorkspaceResponse)
async def get_video_workspace(
    video_id: UUID,
    service: Annotated[VideoService, Depends(get_video_service)],
) -> VideoWorkspaceResponse:
    workspace = await service.get_workspace(video_id)
    return VideoWorkspaceResponse.from_workspace(workspace)


@router.delete("/{video_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_video(
    video_id: UUID,
    service: Annotated[VideoService, Depends(get_video_service)],
) -> None:
    await service.delete_video(video_id)


@router.post("/{video_id}/analyze", response_model=AnalyzeVideoResponse)
async def analyze_video(
    video_id: UUID,
    service: Annotated[AnalysisService, Depends(get_analysis_service)],
    body: AnalyzeVideoRequest | None = None,
) -> AnalyzeVideoResponse:
    params = body or AnalyzeVideoRequest()
    summary = await service.analyze_video(
        video_id=video_id,
        interval_seconds=params.interval_seconds,
        max_frames=params.max_frames,
        replace_existing=params.replace_existing,
    )
    return AnalyzeVideoResponse.from_summary(summary)


@router.post("/{video_id}/inspect-frame", response_model=InspectFrameResponse)
async def inspect_video_frame(
    video_id: UUID,
    body: InspectFrameRequest,
    service: Annotated[AnalysisService, Depends(get_analysis_service)],
) -> InspectFrameResponse:
    summary = await service.inspect_frame(
        video_id=video_id,
        timestamp_seconds=body.timestamp_seconds,
        custom_prompt=body.prompt,
    )
    return InspectFrameResponse.from_summary(summary)


def _to_bbox_tuple(bbox: list[float] | None) -> tuple[float, float, float, float] | None:
    if bbox is None:
        return None
    return (bbox[0], bbox[1], bbox[2], bbox[3])


def _to_bbox_list(
    bboxes: list[list[float]] | None,
) -> list[tuple[float, float, float, float]] | None:
    if bboxes is None:
        return None
    return [(b[0], b[1], b[2], b[3]) for b in bboxes]


@router.post(
    "/{video_id}/annotations",
    response_model=AnnotationResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_video_annotation(
    video_id: UUID,
    body: AnnotationCreateRequest,
    service: Annotated[AnnotationService, Depends(get_annotation_service)],
) -> AnnotationResponse:
    record = service.create_biologist_annotation(
        video_id=video_id,
        frame_analysis_id=body.frame_analysis_id,
        timestamp_seconds=body.timestamp_seconds,
        end_timestamp_seconds=body.end_timestamp_seconds,
        species_label=body.species_label,
        count=body.count,
        notes=body.notes,
        bbox=_to_bbox_tuple(body.bbox),
        bboxes=_to_bbox_list(body.bboxes),
    )
    return AnnotationResponse.from_record(record)


@router.post(
    "/{video_id}/annotations/batch",
    response_model=list[AnnotationResponse],
    status_code=status.HTTP_201_CREATED,
)
def create_video_annotations_batch(
    video_id: UUID,
    body: AnnotationBatchCreateRequest,
    service: Annotated[AnnotationService, Depends(get_annotation_service)],
) -> list[AnnotationResponse]:
    records = service.create_biologist_annotations_batch(
        video_id=video_id,
        frame_analysis_id=body.frame_analysis_id,
        timestamp_seconds=body.timestamp_seconds,
        end_timestamp_seconds=body.end_timestamp_seconds,
        notes=body.notes,
        sightings=[
            (item.species_label, item.count, _to_bbox_tuple(item.bbox), _to_bbox_list(item.bboxes))
            for item in body.sightings
        ],
    )
    return [AnnotationResponse.from_record(record) for record in records]


@router.post(
    "/{video_id}/chat",
    response_model=ChatAskResponse,
    status_code=status.HTTP_201_CREATED,
)
async def ask_video_question(
    video_id: UUID,
    body: ChatAskRequest,
    service: Annotated[ChatService, Depends(get_chat_service)],
) -> ChatAskResponse:
    user_record, assistant_record = await service.ask_video(
        video_id=video_id,
        question=body.question,
    )
    return ChatAskResponse(
        user_message=ChatMessageResponse.from_record(user_record),
        assistant_message=ChatMessageResponse.from_record(assistant_record),
    )
