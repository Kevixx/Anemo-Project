from __future__ import annotations

from urllib.parse import quote

import httpx

from app.exceptions import StorageError


class SupabaseVideoStorage:
    def __init__(
        self,
        *,
        supabase_url: str,
        service_key: str,
        bucket: str,
        timeout_seconds: float = 60.0,
    ) -> None:
        if not supabase_url or not service_key:
            raise StorageError(
                "Supabase storage is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_KEY."
            )
        self._base_url = supabase_url.rstrip("/")
        self._service_key = service_key
        self._bucket = bucket
        self._timeout_seconds = timeout_seconds

    async def upload_video(
        self,
        *,
        object_key: str,
        content: bytes,
        content_type: str,
    ) -> str:
        encoded_key = quote(object_key.lstrip("/"), safe="/")
        upload_url = f"{self._base_url}/storage/v1/object/{self._bucket}/{encoded_key}"
        headers = {
            "apikey": self._service_key,
            "Content-Type": content_type,
            "x-upsert": "true",
        }
        if not self._service_key.startswith("sb_"):
            headers["Authorization"] = f"Bearer {self._service_key}"

        try:
            async with httpx.AsyncClient(timeout=self._timeout_seconds) as client:
                response = await client.post(upload_url, content=content, headers=headers)
        except httpx.HTTPError as exc:
            raise StorageError(f"Unable to reach Supabase Storage: {exc}") from exc

        if response.status_code >= 400:
            raise StorageError(
                f"Supabase Storage upload failed (HTTP {response.status_code}): "
                f"{response.text[:200]}"
            )

        return f"{self._base_url}/storage/v1/object/public/{self._bucket}/{encoded_key}"
