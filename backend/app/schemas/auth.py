from __future__ import annotations

from pydantic import BaseModel, Field

from app.domain.entities import AuthenticatedUser, AuthSession


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=1, max_length=256)


class RefreshTokenRequest(BaseModel):
    refresh_token: str = Field(min_length=1)


class UserResponse(BaseModel):
    id: str
    email: str

    @classmethod
    def from_user(cls, user: AuthenticatedUser) -> UserResponse:
        return cls(id=user.id, email=user.email)


class AuthSessionResponse(BaseModel):
    access_token: str
    refresh_token: str
    expires_in: int
    user: UserResponse

    @classmethod
    def from_session(cls, session: AuthSession) -> AuthSessionResponse:
        return cls(
            access_token=session.access_token,
            refresh_token=session.refresh_token,
            expires_in=session.expires_in,
            user=UserResponse.from_user(session.user),
        )
