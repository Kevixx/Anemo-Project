from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, UploadFile, status

from app.api.deps import get_current_user, get_video_service
from app.config import Settings, get_settings
from app.domain.entities import VideoUploadPayload
from app.exceptions import PayloadTooLargeError
from app.schemas.video import VideoResponse, VideoWorkspaceResponse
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
    record = await service.get_video(video_id)
    return VideoWorkspaceResponse(video=VideoResponse.from_record(record))
