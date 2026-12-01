from __future__ import annotations

from collections.abc import Generator
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.domain.interfaces import VideoDurationProber, VideoRepository, VideoStorage
from app.infrastructure.db.video_repository import SqlAlchemyVideoRepository
from app.infrastructure.storage.local_storage import LocalVideoStorage
from app.infrastructure.storage.supabase_storage import SupabaseVideoStorage
from app.infrastructure.video.duration_prober import FfprobeDurationProber
from app.services.video_service import VideoService


def get_db_session(request: Request) -> Generator[Session, None, None]:
    session_factory = request.app.state.session_factory
    with session_factory() as session:
        yield session


def get_video_repository(
    session: Annotated[Session, Depends(get_db_session)],
) -> VideoRepository:
    return SqlAlchemyVideoRepository(session)


def get_video_storage(
    settings: Annotated[Settings, Depends(get_settings)],
) -> VideoStorage:
    if settings.effective_storage_backend == "supabase":
        return SupabaseVideoStorage(
            supabase_url=settings.supabase_url,
            service_key=settings.supabase_service_key,
            bucket=settings.supabase_bucket,
            timeout_seconds=settings.storage_timeout_seconds,
        )
    return LocalVideoStorage(
        upload_dir=settings.local_upload_dir,
        public_api_base_url=settings.public_api_base_url,
    )


def get_duration_prober() -> VideoDurationProber:
    return FfprobeDurationProber()


def get_video_service(
    repository: Annotated[VideoRepository, Depends(get_video_repository)],
    storage: Annotated[VideoStorage, Depends(get_video_storage)],
    duration_prober: Annotated[VideoDurationProber, Depends(get_duration_prober)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> VideoService:
    return VideoService(
        repository=repository,
        storage=storage,
        duration_prober=duration_prober,
        max_upload_size_bytes=settings.max_upload_size_bytes,
    )
