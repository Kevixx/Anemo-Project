from __future__ import annotations

import asyncio
from uuid import uuid4

import pytest

from app.domain.entities import VideoUploadPayload
from app.domain.enums import VideoStatus
from app.exceptions import (
    InvalidVideoFormatError,
    NotFoundError,
    PayloadTooLargeError,
    StorageError,
)
from app.services.video_service import VideoService
from tests.fakes import FakeDurationProber, InMemoryVideoRepository, InMemoryVideoStorage


def _build_service(
    *,
    max_bytes: int = 50 * 1024 * 1024,
    storage_fails: bool = False,
) -> tuple[VideoService, InMemoryVideoRepository, InMemoryVideoStorage]:
    repo = InMemoryVideoRepository()
    storage = InMemoryVideoStorage(should_fail=storage_fails)
    prober = FakeDurationProber(duration_seconds=18.4)
    service = VideoService(
        repository=repo,
        storage=storage,
        duration_prober=prober,
        max_upload_size_bytes=max_bytes,
    )
    return service, repo, storage


def test_upload_video_persists_object_key_and_returns_signed_url() -> None:
    service, repo, storage = _build_service()
    payload = VideoUploadPayload(
        filename="harbour-01.mp4",
        content_type="video/mp4",
        content=b"\x00\x00\x00\x18ftypmp42",
    )

    record = asyncio.run(service.upload_video(payload))

    assert record.filename == "harbour-01.mp4"
    assert record.status == VideoStatus.UPLOADED
    assert record.duration_seconds == 18.4
    assert record.video_url.startswith("https://storage.test/signed/")
    assert "?token=signed123" in record.video_url

    stored_row = repo.get_by_id(record.id)
    assert stored_row is not None
    assert stored_row.video_url.endswith(".mp4")
    assert "?token=" not in stored_row.video_url
    assert len(storage.stored_objects) == 1

    fetched = asyncio.run(service.get_video(record.id))
    assert fetched.video_url == record.video_url


def test_upload_video_accepts_mov_with_octet_stream_mime() -> None:
    service, _, storage = _build_service()
    payload = VideoUploadPayload(
        filename="windfarm.MOV",
        content_type="application/octet-stream",
        content=b"mov-bytes",
    )

    record = asyncio.run(service.upload_video(payload))

    assert record.filename == "windfarm.MOV"
    object_key = next(iter(storage.content_types))
    assert storage.content_types[object_key] == "video/quicktime"


def test_upload_video_rejects_unsupported_extension() -> None:
    service, _, _ = _build_service()
    payload = VideoUploadPayload(
        filename="notes.txt",
        content_type="text/plain",
        content=b"not a video",
    )

    with pytest.raises(InvalidVideoFormatError):
        asyncio.run(service.upload_video(payload))


def test_upload_video_rejects_oversized_payload() -> None:
    service, _, _ = _build_service(max_bytes=1024)
    payload = VideoUploadPayload(
        filename="large.mp4",
        content_type="video/mp4",
        content=b"x" * 1025,
    )

    with pytest.raises(PayloadTooLargeError):
        asyncio.run(service.upload_video(payload))


def test_upload_video_propagates_storage_error_without_creating_db_row() -> None:
    service, repo, _ = _build_service(storage_fails=True)
    payload = VideoUploadPayload(
        filename="harbour-02.webm",
        content_type="video/webm",
        content=b"webm-bytes",
    )

    with pytest.raises(StorageError):
        asyncio.run(service.upload_video(payload))

    assert repo.list_all() == []


def test_get_video_raises_not_found_for_unknown_id() -> None:
    service, _, _ = _build_service()

    with pytest.raises(NotFoundError) as exc_info:
        asyncio.run(service.get_video(uuid4()))

    assert exc_info.value.code == "video_not_found"
