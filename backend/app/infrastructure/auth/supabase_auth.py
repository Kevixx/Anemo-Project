from __future__ import annotations

from typing import Any

import httpx

from app.domain.entities import AuthenticatedUser, AuthSession
from app.exceptions import AuthenticationError, StorageError


class SupabaseAuthProvider:
    """Invite-only authentication adapter backed by Supabase Auth REST API."""

    def __init__(
        self,
        *,
        supabase_url: str,
        api_key: str,
        timeout_seconds: float = 15.0,
    ) -> None:
        if not supabase_url or not api_key:
            raise StorageError(
                "Supabase Auth is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_KEY."
            )
        self._base_url = supabase_url.rstrip("/")
        self._api_key = api_key
        self._timeout_seconds = timeout_seconds

    async def sign_in_with_password(self, *, email: str, password: str) -> AuthSession:
        url = f"{self._base_url}/auth/v1/token?grant_type=password"
        payload = {"email": email.strip(), "password": password}
        data = await self._post_token_request(
            url,
            payload,
            invalid_msg="Invalid email or password.",
        )
        return self._parse_session(data)

    async def refresh_session(self, *, refresh_token: str) -> AuthSession:
        url = f"{self._base_url}/auth/v1/token?grant_type=refresh_token"
        payload = {"refresh_token": refresh_token}
        data = await self._post_token_request(
            url,
            payload,
            invalid_msg="Session expired. Please sign in again.",
        )
        return self._parse_session(data)

    async def verify_access_token(self, access_token: str) -> AuthenticatedUser:
        url = f"{self._base_url}/auth/v1/user"
        headers = {
            "apikey": self._api_key,
            "Authorization": f"Bearer {access_token}",
        }
        try:
            async with httpx.AsyncClient(timeout=self._timeout_seconds) as client:
                response = await client.get(url, headers=headers)
        except httpx.HTTPError as exc:
            raise StorageError(f"Unable to reach Supabase Auth: {exc}") from exc

        if response.status_code in (401, 403):
            raise AuthenticationError("Session expired or invalid token. Please sign in again.")
        if response.status_code >= 400:
            raise StorageError(f"Supabase Auth verification failed (HTTP {response.status_code}).")

        payload = response.json()
        user_id = str(payload.get("id", "")).strip()
        email = str(payload.get("email", "")).strip()
        if not user_id or not email:
            raise AuthenticationError("Invalid user token payload.")
        return AuthenticatedUser(id=user_id, email=email)

    async def _post_token_request(
        self,
        url: str,
        payload: dict[str, Any],
        *,
        invalid_msg: str,
    ) -> dict[str, Any]:
        headers = {
            "apikey": self._api_key,
            "Content-Type": "application/json",
        }
        try:
            async with httpx.AsyncClient(timeout=self._timeout_seconds) as client:
                response = await client.post(url, json=payload, headers=headers)
        except httpx.HTTPError as exc:
            raise StorageError(f"Unable to reach Supabase Auth: {exc}") from exc

        if response.status_code in (400, 401, 403):
            raise AuthenticationError(invalid_msg)
        if response.status_code >= 400:
            raise StorageError(f"Supabase Auth error (HTTP {response.status_code}).")

        return response.json()

    @staticmethod
    def _parse_session(data: dict[str, Any]) -> AuthSession:
        access_token = str(data.get("access_token", "")).strip()
        refresh_token = str(data.get("refresh_token", "")).strip()
        expires_in = int(data.get("expires_in", 3600))
        user_data = data.get("user") or {}
        user_id = str(user_data.get("id", "")).strip()
        email = str(user_data.get("email", "")).strip()

        if not access_token or not user_id or not email:
            raise AuthenticationError("Supabase Auth returned an incomplete session.")

        return AuthSession(
            access_token=access_token,
            refresh_token=refresh_token,
            expires_in=expires_in,
            user=AuthenticatedUser(id=user_id, email=email),
        )
