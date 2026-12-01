from __future__ import annotations

from collections.abc import Generator
from typing import Annotated

from fastapi import Depends, Header, Request
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.domain.entities import AuthenticatedUser
from app.domain.interfaces import (
    AnnotationRepository,
    AuthProvider,
    ChatMessageRepository,
    FrameAnalysisRepository,
    FrameSampler,
    FrameVisionAnalyzer,
    VideoChatClient,
    VideoDurationProber,
    VideoRepository,
    VideoSplitter,
    VideoStorage,
)
from app.exceptions import AuthenticationError
from app.infrastructure.auth.supabase_auth import SupabaseAuthProvider
from app.infrastructure.db.video_repository import SqlAlchemyVideoRepository
from app.infrastructure.db.workspace_repositories import (
    SqlAlchemyAnnotationRepository,
    SqlAlchemyChatMessageRepository,
    SqlAlchemyFrameAnalysisRepository,
)
from app.infrastructure.ml.featherless_chat import FeatherlessChatClient
from app.infrastructure.ml.featherless_vision import FeatherlessVisionAnalyzer
from app.infrastructure.storage.local_storage import LocalVideoStorage
from app.infrastructure.storage.supabase_storage import SupabaseVideoStorage
from app.infrastructure.video.duration_prober import FfprobeDurationProber
from app.infrastructure.video.frame_sampler import FfmpegFrameSampler
from app.infrastructure.video.video_splitter import FfmpegVideoSplitter
from app.services.analysis_service import AnalysisService
from app.services.annotation_service import AnnotationService
from app.services.chat_service import ChatService
from app.services.video_service import VideoService


def get_db_session(request: Request) -> Generator[Session, None, None]:
    session_factory = request.app.state.session_factory
    with session_factory() as session:
        yield session


def get_auth_provider(
    settings: Annotated[Settings, Depends(get_settings)],
) -> AuthProvider:
    return SupabaseAuthProvider(
        supabase_url=settings.supabase_url,
        api_key=settings.supabase_auth_api_key,
        timeout_seconds=settings.auth_timeout_seconds,
    )


async def get_current_user(
    auth_provider: Annotated[AuthProvider, Depends(get_auth_provider)],
    authorization: Annotated[str | None, Header()] = None,
) -> AuthenticatedUser:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise AuthenticationError("Authentication required. Please sign in.")

    token = authorization[7:].strip()
    if not token:
        raise AuthenticationError("Authentication token is missing.")

    return await auth_provider.verify_access_token(token)


def get_video_repository(
    session: Annotated[Session, Depends(get_db_session)],
) -> VideoRepository:
    return SqlAlchemyVideoRepository(session)


def get_frame_analysis_repository(
    session: Annotated[Session, Depends(get_db_session)],
) -> FrameAnalysisRepository:
    return SqlAlchemyFrameAnalysisRepository(session)


def get_annotation_repository(
    session: Annotated[Session, Depends(get_db_session)],
) -> AnnotationRepository:
    return SqlAlchemyAnnotationRepository(session)


def get_chat_message_repository(
    session: Annotated[Session, Depends(get_db_session)],
) -> ChatMessageRepository:
    return SqlAlchemyChatMessageRepository(session)


def get_video_storage(
    settings: Annotated[Settings, Depends(get_settings)],
) -> VideoStorage:
    if settings.effective_storage_backend == "supabase":
        return SupabaseVideoStorage(
            supabase_url=settings.supabase_url,
            service_key=settings.supabase_service_key,
            bucket=settings.supabase_bucket,
            signed_url_expires_in=settings.signed_url_expires_in_seconds,
            timeout_seconds=settings.storage_timeout_seconds,
        )
    return LocalVideoStorage(
        upload_dir=settings.local_upload_dir,
        public_api_base_url=settings.public_api_base_url,
    )


def get_duration_prober() -> VideoDurationProber:
    return FfprobeDurationProber()


def get_video_splitter() -> VideoSplitter:
    return FfmpegVideoSplitter()


def get_frame_sampler() -> FrameSampler:
    return FfmpegFrameSampler()


def get_vision_analyzer(
    settings: Annotated[Settings, Depends(get_settings)],
) -> FrameVisionAnalyzer:
    return FeatherlessVisionAnalyzer(
        base_url=settings.featherless_base_url,
        api_key=settings.featherless_api_key,
        model=settings.featherless_vision_model,
        timeout_seconds=settings.ml_timeout_seconds,
    )


def get_chat_client(
    settings: Annotated[Settings, Depends(get_settings)],
) -> VideoChatClient:
    return FeatherlessChatClient(
        base_url=settings.featherless_base_url,
        api_key=settings.featherless_api_key,
        model=settings.featherless_chat_model,
        timeout_seconds=settings.ml_timeout_seconds,
    )


def get_video_service(
    repository: Annotated[VideoRepository, Depends(get_video_repository)],
    frame_analysis_repository: Annotated[
        FrameAnalysisRepository, Depends(get_frame_analysis_repository)
    ],
    annotation_repository: Annotated[AnnotationRepository, Depends(get_annotation_repository)],
    chat_message_repository: Annotated[ChatMessageRepository, Depends(get_chat_message_repository)],
    storage: Annotated[VideoStorage, Depends(get_video_storage)],
    duration_prober: Annotated[VideoDurationProber, Depends(get_duration_prober)],
    video_splitter: Annotated[VideoSplitter, Depends(get_video_splitter)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> VideoService:
    return VideoService(
        repository=repository,
        frame_analysis_repository=frame_analysis_repository,
        annotation_repository=annotation_repository,
        chat_message_repository=chat_message_repository,
        storage=storage,
        duration_prober=duration_prober,
        video_splitter=video_splitter,
        max_upload_size_bytes=settings.max_upload_size_bytes,
        split_threshold_bytes=settings.split_threshold_bytes,
    )


def get_annotation_service(
    video_repository: Annotated[VideoRepository, Depends(get_video_repository)],
    annotation_repository: Annotated[AnnotationRepository, Depends(get_annotation_repository)],
) -> AnnotationService:
    return AnnotationService(
        video_repository=video_repository,
        annotation_repository=annotation_repository,
    )


def get_analysis_service(
    video_repository: Annotated[VideoRepository, Depends(get_video_repository)],
    frame_analysis_repository: Annotated[
        FrameAnalysisRepository, Depends(get_frame_analysis_repository)
    ],
    annotation_repository: Annotated[AnnotationRepository, Depends(get_annotation_repository)],
    storage: Annotated[VideoStorage, Depends(get_video_storage)],
    frame_sampler: Annotated[FrameSampler, Depends(get_frame_sampler)],
    vision_analyzer: Annotated[FrameVisionAnalyzer, Depends(get_vision_analyzer)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> AnalysisService:
    return AnalysisService(
        video_repository=video_repository,
        frame_analysis_repository=frame_analysis_repository,
        annotation_repository=annotation_repository,
        storage=storage,
        frame_sampler=frame_sampler,
        vision_analyzer=vision_analyzer,
        max_concurrency=settings.ml_max_concurrency,
    )


def get_chat_service(
    video_repository: Annotated[VideoRepository, Depends(get_video_repository)],
    frame_analysis_repository: Annotated[
        FrameAnalysisRepository, Depends(get_frame_analysis_repository)
    ],
    annotation_repository: Annotated[AnnotationRepository, Depends(get_annotation_repository)],
    chat_message_repository: Annotated[ChatMessageRepository, Depends(get_chat_message_repository)],
    chat_client: Annotated[VideoChatClient, Depends(get_chat_client)],
) -> ChatService:
    return ChatService(
        video_repository=video_repository,
        frame_analysis_repository=frame_analysis_repository,
        annotation_repository=annotation_repository,
        chat_message_repository=chat_message_repository,
        chat_client=chat_client,
    )
