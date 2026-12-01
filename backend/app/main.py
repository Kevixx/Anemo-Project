from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.routes import annotations, auth, health, videos
from app.config import Settings, get_settings
from app.exceptions import register_exception_handlers
from app.infrastructure.db import models as _models  # noqa: F401
from app.infrastructure.db.session import (
    Base,
    build_engine,
    build_session_factory,
    ensure_schema_columns,
)


def create_app(settings: Settings | None = None) -> FastAPI:
    app_settings = settings or get_settings()
    engine = build_engine(app_settings)
    session_factory = build_session_factory(engine)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        Base.metadata.create_all(bind=engine)
        ensure_schema_columns(engine)
        if app_settings.effective_storage_backend == "local":
            app_settings.local_upload_dir.mkdir(parents=True, exist_ok=True)
        yield
        engine.dispose()

    app = FastAPI(title=app_settings.app_name, lifespan=lifespan)
    app.state.engine = engine
    app.state.session_factory = session_factory
    if settings is not None:
        app.dependency_overrides[get_settings] = lambda: app_settings

    app.add_middleware(
        CORSMiddleware,
        allow_origins=app_settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_exception_handlers(app)
    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(videos.router)
    app.include_router(annotations.router)

    if app_settings.effective_storage_backend == "local":
        app_settings.local_upload_dir.mkdir(parents=True, exist_ok=True)
        app.mount(
            "/media",
            StaticFiles(directory=app_settings.local_upload_dir),
            name="media",
        )

    return app


app = create_app()
