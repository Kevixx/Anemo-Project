from __future__ import annotations

import re

import httpx

from app.exceptions import MLInferenceError

THINK_TAG_PATTERN = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)


class FeatherlessChatClient:
    """Text-chat adapter calling Featherless.ai's OpenAI-compatible completions API."""

    def __init__(
        self,
        *,
        base_url: str,
        api_key: str,
        model: str,
        timeout_seconds: float = 60.0,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._api_key = api_key
        self._model = model
        self._timeout_seconds = timeout_seconds

    async def answer_question(
        self,
        *,
        system_prompt: str,
        messages: list[dict[str, str]],
    ) -> str:
        if not self._api_key or not self._model:
            raise MLInferenceError(
                "Featherless.ai chat inference is not configured. "
                "Set FEATHERLESS_API_KEY and FEATHERLESS_CHAT_MODEL."
            )

        payload = {
            "model": self._model,
            "temperature": 0.25,
            "max_tokens": 512,
            "messages": [{"role": "system", "content": system_prompt}, *messages],
        }
        headers = {
            "Authorization": f"Bearer {self._api_key}",
            "Content-Type": "application/json",
        }

        try:
            async with httpx.AsyncClient(timeout=self._timeout_seconds) as client:
                response = await client.post(
                    f"{self._base_url}/chat/completions",
                    json=payload,
                    headers=headers,
                )
        except httpx.HTTPError as exc:
            raise MLInferenceError(f"Unable to reach Featherless.ai: {exc}") from exc

        if response.status_code >= 400:
            raise MLInferenceError(
                f"Featherless.ai chat request failed (HTTP {response.status_code}): "
                f"{response.text[:240]}"
            )

        data = response.json()
        choices = data.get("choices") or []
        if not choices:
            raise MLInferenceError("Featherless.ai returned no chat completion choices.")

        message_content = choices[0].get("message", {}).get("content", "")
        if isinstance(message_content, list):
            raw_content = "\n".join(
                part.get("text", "")
                for part in message_content
                if isinstance(part, dict) and part.get("type") == "text"
            )
        else:
            raw_content = str(message_content)

        cleaned = THINK_TAG_PATTERN.sub("", raw_content).strip()
        if not cleaned:
            raise MLInferenceError("Featherless.ai returned an empty answer.")
        return cleaned
