from __future__ import annotations

import base64
import time

import httpx

from app.domain.entities import VisionFrameResult
from app.exceptions import MLInferenceError
from app.infrastructure.ml.vision_parser import (
    build_frame_analysis_prompt,
    parse_vision_response,
)


class FeatherlessVisionAnalyzer:
    """Multimodal vision adapter calling Featherless.ai's OpenAI-compatible API."""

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

    async def analyze_frame(
        self,
        *,
        jpeg_bytes: bytes,
        timestamp_seconds: float,
        custom_prompt: str | None = None,
    ) -> VisionFrameResult:
        if not self._api_key or not self._model:
            raise MLInferenceError(
                "Featherless.ai vision inference is not configured. "
                "Set FEATHERLESS_API_KEY and FEATHERLESS_VISION_MODEL."
            )

        encoded = base64.b64encode(jpeg_bytes).decode("ascii")
        prompt = build_frame_analysis_prompt(timestamp_seconds, custom_prompt)

        payload = {
            "model": self._model,
            "temperature": 0.1,
            "max_tokens": 1200,
            "messages": [
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {
                            "type": "image_url",
                            "image_url": {"url": f"data:image/jpeg;base64,{encoded}"},
                        },
                    ],
                }
            ],
        }
        headers = {
            "Authorization": f"Bearer {self._api_key}",
            "Content-Type": "application/json",
        }

        started_at = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=self._timeout_seconds) as client:
                response = await client.post(
                    f"{self._base_url}/chat/completions",
                    json=payload,
                    headers=headers,
                )
        except httpx.HTTPError as exc:
            raise MLInferenceError(f"Unable to reach Featherless.ai: {exc}") from exc
        latency_ms = round((time.perf_counter() - started_at) * 1000)

        if response.status_code >= 400:
            raise MLInferenceError(
                f"Featherless.ai vision request failed (HTTP {response.status_code}): "
                f"{response.text[:240]}"
            )

        data = response.json()
        choices = data.get("choices") or []
        if not choices:
            raise MLInferenceError("Featherless.ai returned no completion choices.")

        message_content = choices[0].get("message", {}).get("content", "")
        if isinstance(message_content, list):
            text_parts = [
                part.get("text", "")
                for part in message_content
                if isinstance(part, dict) and part.get("type") == "text"
            ]
            raw_text = "\n".join(text_parts)
        else:
            raw_text = str(message_content)

        parsed = parse_vision_response(raw_text)
        enriched_output = {
            "model": self._model,
            "latency_ms": latency_ms,
            "prompt": prompt,
            "raw_response": raw_text,
            "parsed": parsed.raw_output,
        }
        return VisionFrameResult(
            has_marine_life=parsed.has_marine_life,
            summary=parsed.summary,
            detections=parsed.detections,
            raw_output=enriched_output,
        )
