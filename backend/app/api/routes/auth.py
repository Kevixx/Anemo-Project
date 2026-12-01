from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.deps import get_auth_provider, get_current_user
from app.domain.entities import AuthenticatedUser
from app.domain.interfaces import AuthProvider
from app.schemas.auth import (
    AuthSessionResponse,
    LoginRequest,
    RefreshTokenRequest,
    UserResponse,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=AuthSessionResponse)
async def login(
    body: LoginRequest,
    auth_provider: Annotated[AuthProvider, Depends(get_auth_provider)],
) -> AuthSessionResponse:
    session = await auth_provider.sign_in_with_password(
        email=body.email,
        password=body.password,
    )
    return AuthSessionResponse.from_session(session)


@router.post("/refresh", response_model=AuthSessionResponse)
async def refresh_token(
    body: RefreshTokenRequest,
    auth_provider: Annotated[AuthProvider, Depends(get_auth_provider)],
) -> AuthSessionResponse:
    session = await auth_provider.refresh_session(refresh_token=body.refresh_token)
    return AuthSessionResponse.from_session(session)


@router.get("/me", response_model=UserResponse)
async def current_user(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> UserResponse:
    return UserResponse.from_user(user)
