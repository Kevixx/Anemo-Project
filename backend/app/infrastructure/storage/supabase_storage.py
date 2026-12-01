from __future__ import annotations

from urllib.parse import quote, unquote

import httpx

from app.exceptions import StorageError


class SupabaseVideoStorage:
    """Private Supabase Object Storage adapter with short-lived Signed URLs."""

    def __init__(
        self,
        *,
        supabase_url: str,
        service_key: str,
        bucket: str,
        signed_url_expires_in: int = 3600,
        timeout_seconds: float = 60.0,
    ) -> None:
        if not supabase_url or not service_key:
            raise StorageError(
                "Supabase storage is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_KEY."
            )
        self._base_url = supabase_url.rstrip("/")
        self._service_key = service_key
        self._bucket = bucket
        self._signed_url_expires_in = signed_url_expires_in
        self._timeout_seconds = timeout_seconds

    async def upload_video(
        self,
        *,
        object_key: str,
        content: bytes,
        content_type: str,
    ) -> str:
        clean_key = object_key.lstrip("/")
        encoded_key = quote(clean_key, safe="/")
        upload_url = f"{self._base_url}/storage/v1/object/{self._bucket}/{encoded_key}"
        headers = {
            **self._auth_headers(),
            "Content-Type": content_type,
            "x-upsert": "true",
        }

        try:
            transfer_timeout = httpx.Timeout(
                connect=15.0,
                read=max(120.0, self._timeout_seconds),
                write=max(180.0, self._timeout_seconds),
                pool=15.0,
            )
            async with httpx.AsyncClient(timeout=transfer_timeout) as client:
                response = await client.post(upload_url, content=content, headers=headers)
        except httpx.HTTPError as exc:
            raise StorageError(f"Unable to reach Supabase Storage: {exc}") from exc

        if response.status_code >= 400:
            raise StorageError(
                f"Supabase Storage upload failed (HTTP {response.status_code}): "
                f"{response.text[:200]}"
            )

        return clean_key

    async def resolve_playback_url(self, stored_ref: str) -> str:
        object_key = self._extract_object_key(stored_ref)
        if object_key is None:
            return stored_ref

        encoded_key = quote(object_key.lstrip("/"), safe="/")
        sign_url = f"{self._base_url}/storage/v1/object/sign/{self._bucket}/{encoded_key}"
        headers = {
            **self._auth_headers(),
            "Content-Type": "application/json",
        }

        try:
            async with httpx.AsyncClient(timeout=self._timeout_seconds) as client:
                response = await client.post(
                    sign_url,
                    json={"expiresIn": self._signed_url_expires_in},
                    headers=headers,
                )
        except httpx.HTTPError as exc:
            raise StorageError(f"Unable to create signed video URL: {exc}") from exc

        if response.status_code >= 400:
            raise StorageError(
                f"Supabase signed URL generation failed (HTTP {response.status_code}): "
                f"{response.text[:200]}"
            )

        payload = response.json()
        signed_path = payload.get("signedURL") or payload.get("signedUrl")
        if not signed_path:
            raise StorageError("Supabase Storage did not return a signedURL.")

        if signed_path.startswith("http://") or signed_path.startswith("https://"):
            return signed_path
        if signed_path.startswith("/storage/v1"):
            return f"{self._base_url}{signed_path}"
        return f"{self._base_url}/storage/v1{signed_path}"

    async def download_video(self, stored_ref: str) -> bytes:
        object_key = self._extract_object_key(stored_ref)
        if object_key is None:
            download_url = stored_ref
            headers: dict[str, str] = {}
        else:
            encoded_key = quote(object_key.lstrip("/"), safe="/")
            download_url = f"{self._base_url}/storage/v1/object/{self._bucket}/{encoded_key}"
            headers = self._auth_headers()

        try:
            transfer_timeout = httpx.Timeout(
                connect=15.0,
                read=max(120.0, self._timeout_seconds),
                write=max(120.0, self._timeout_seconds),
                pool=15.0,
            )
            async with httpx.AsyncClient(timeout=transfer_timeout) as client:
                response = await client.get(download_url, headers=headers)
        except httpx.HTTPError as exc:
            raise StorageError(f"Unable to download video from Supabase Storage: {exc}") from exc

        if response.status_code >= 400:
            raise StorageError(
                f"Supabase Storage download failed (HTTP {response.status_code}): "
                f"{response.text[:200]}"
            )
        return response.content

    async def delete_video(self, stored_ref: str) -> None:
        object_key = self._extract_object_key(stored_ref)
        if object_key is None:
            return

        encoded_key = quote(object_key.lstrip("/"), safe="/")
        delete_url = f"{self._base_url}/storage/v1/object/{self._bucket}/{encoded_key}"
        try:
            async with httpx.AsyncClient(timeout=self._timeout_seconds) as client:
                response = await client.delete(delete_url, headers=self._auth_headers())
        except httpx.HTTPError:
            return

        if response.status_code not in (200, 204, 400, 404):
            raise StorageError(
                f"Supabase Storage delete failed (HTTP {response.status_code}): "
                f"{response.text[:200]}"
            )

    def _auth_headers(self) -> dict[str, str]:
        headers = {"apikey": self._service_key}
        if not self._service_key.startswith("sb_"):
            headers["Authorization"] = f"Bearer {self._service_key}"
        return headers

    def _extract_object_key(self, stored_ref: str) -> str | None:
        if not stored_ref.startswith(("http://", "https://")):
            return stored_ref.lstrip("/")

        public_prefix = f"{self._base_url}/storage/v1/object/public/{self._bucket}/"
        if stored_ref.startswith(public_prefix):
            return unquote(stored_ref.removeprefix(public_prefix))

        return None
