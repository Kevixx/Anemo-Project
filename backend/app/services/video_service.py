from __future__ import annotations

from dataclasses import replace
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID, uuid4

from app.domain.entities import VideoRecord, VideoUploadPayload, VideoWorkspaceData
from app.domain.enums import VideoStatus
from app.domain.interfaces import (
    AnnotationRepository,
    ChatMessageRepository,
    FrameAnalysisRepository,
    VideoDurationProber,
    VideoRepository,
    VideoStorage,
)
from app.exceptions import InvalidVideoFormatError, NotFoundError, PayloadTooLargeError

ALLOWED_VIDEO_EXTENSIONS: dict[str, str] = {
    ".mp4": "video/mp4",
    ".mov": "video/quicktime",
    ".webm": "video/webm",
}

ALLOWED_VIDEO_MIME_TYPES: set[str] = {
    "video/mp4",
    "video/quicktime",
    "video/webm",
    "application/octet-stream",
}


class VideoService:
    def __init__(
        self,
        *,
        repository: VideoRepository,
        storage: VideoStorage,
        duration_prober: VideoDurationProber,
        max_upload_size_bytes: int,
        frame_analysis_repository: FrameAnalysisRepository | None = None,
        annotation_repository: AnnotationRepository | None = None,
        chat_message_repository: ChatMessageRepository | None = None,
    ) -> None:
        self._repository = repository
        self._storage = storage
        self._duration_prober = duration_prober
        self._max_upload_size_bytes = max_upload_size_bytes
        self._frame_analysis_repository = frame_analysis_repository
        self._annotation_repository = annotation_repository
        self._chat_message_repository = chat_message_repository

    async def upload_video(self, payload: VideoUploadPayload) -> VideoRecord:
        sanitized_name = self._sanitize_filename(payload.filename)
        extension, resolved_mime = self._validate_video_metadata(
            filename=sanitized_name,
            content_type=payload.content_type,
        )
        self._validate_video_size(payload.content)

        video_id = uuid4()
        object_key = f"{video_id}{extension}"

        duration_seconds = await self._duration_prober.probe_duration_seconds(
            payload.content,
            extension,
        )
        stored_ref = await self._storage.upload_video(
            object_key=object_key,
            content=payload.content,
            content_type=resolved_mime,
        )

        record = VideoRecord(
            id=video_id,
            filename=sanitized_name,
            video_url=stored_ref,
            duration_seconds=duration_seconds,
            status=VideoStatus.UPLOADED,
            created_at=datetime.now(UTC),
        )
        saved = self._repository.create(record)
        playback_url = await self._storage.resolve_playback_url(saved.video_url)
        return replace(saved, video_url=playback_url)

    async def get_video(self, video_id: UUID) -> VideoRecord:
        record = self._repository.get_by_id(video_id)
        if record is None:
            raise NotFoundError(
                f"Video '{video_id}' was not found.",
                code="video_not_found",
            )
        playback_url = await self._storage.resolve_playback_url(record.video_url)
        return replace(record, video_url=playback_url)

    async def get_workspace(self, video_id: UUID) -> VideoWorkspaceData:
        video = await self.get_video(video_id)
        frame_analyses = (
            self._frame_analysis_repository.list_by_video_id(video_id)
            if self._frame_analysis_repository is not None
            else []
        )
        annotations = (
            self._annotation_repository.list_by_video_id(video_id)
            if self._annotation_repository is not None
            else []
        )
        chat_messages = (
            self._chat_message_repository.list_by_video_id(video_id)
            if self._chat_message_repository is not None
            else []
        )
        return VideoWorkspaceData(
            video=video,
            frame_analyses=frame_analyses,
            annotations=annotations,
            chat_messages=chat_messages,
        )

    def list_videos(self) -> list[VideoRecord]:
        return self._repository.list_all()

    async def delete_video(self, video_id: UUID) -> None:
        record = self._repository.get_by_id(video_id)
        if record is None:
            raise NotFoundError(
                f"Video '{video_id}' was not found.",
                code="video_not_found",
            )
        self._repository.delete(video_id)
        await self._storage.delete_video(record.video_url)

    @staticmethod
    def _sanitize_filename(raw_name: str) -> str:
        clean_name = Path(raw_name or "").name.strip()
        if not clean_name:
            raise InvalidVideoFormatError("Uploaded file must have a valid filename.")
        return clean_name

    @staticmethod
    def _validate_video_metadata(*, filename: str, content_type: str) -> tuple[str, str]:
        extension = Path(filename).suffix.lower()
        if extension not in ALLOWED_VIDEO_EXTENSIONS:
            raise InvalidVideoFormatError(
                "Unsupported video format. Please upload an .mp4, .mov, or .webm file."
            )

        normalized_mime = (content_type or "").split(";")[0].strip().lower()
        if normalized_mime and normalized_mime not in ALLOWED_VIDEO_MIME_TYPES:
            raise InvalidVideoFormatError(
                f"Unsupported content type '{normalized_mime}'. "
                "Please upload an .mp4, .mov, or .webm file."
            )

        resolved_mime = (
            ALLOWED_VIDEO_EXTENSIONS[extension]
            if not normalized_mime or normalized_mime == "application/octet-stream"
            else normalized_mime
        )
        return extension, resolved_mime

    def _validate_video_size(self, content: bytes) -> None:
        if not content:
            raise InvalidVideoFormatError("Uploaded video file is empty.")
        if len(content) > self._max_upload_size_bytes:
            max_mb = self._max_upload_size_bytes // (1024 * 1024)
            raise PayloadTooLargeError(
                f"Video exceeds the maximum upload size of {max_mb} MB."
            )
