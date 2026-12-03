from __future__ import annotations

import json
import re
from typing import Any

from pydantic import BaseModel, Field, ValidationError

from app.domain.entities import DetectedSpecies, VisionFrameResult

THINK_BLOCK_RE = re.compile(r"<think>.*?</think>", flags=re.DOTALL | re.IGNORECASE)
CODE_FENCE_RE = re.compile(r"```(?:json)?\s*(.*?)\s*```", flags=re.DOTALL | re.IGNORECASE)
OPEN_FENCE_RE = re.compile(r"^```(?:json)?\s*", flags=re.IGNORECASE)
HAS_MARINE_LIFE_RE = re.compile(r'"has_marine_life"\s*:\s*(true|false)', flags=re.IGNORECASE)
SUMMARY_FIELD_RE = re.compile(r'"summary"\s*:\s*"((?:[^"\\]|\\.)*)"')


class _ParsedDetection(BaseModel):
    species_label: str = Field(min_length=1, max_length=255)
    count: int = Field(default=1, ge=1, le=1000)
    notes: str = Field(default="", max_length=500)
    bbox: list[float] | None = None


class _ParsedVisionOutput(BaseModel):
    has_marine_life: bool = False
    summary: str = Field(default="", max_length=600)
    detections: list[_ParsedDetection] = Field(default_factory=list)


def normalize_bbox(raw_bbox: list[float] | None) -> tuple[float, float, float, float] | None:
    """Normalize [x1, y1, x2, y2] from 0..1, 0..100, or 0..1000 into canonical [0.0, 1.0]."""
    if not raw_bbox or len(raw_bbox) != 4:
        return None
    try:
        vals = [float(v) for v in raw_bbox]
    except (TypeError, ValueError):
        return None

    max_val = max(vals)
    if max_val <= 1.0:
        scale = 1.0
    elif max_val <= 100.0:
        scale = 100.0
    elif max_val <= 1000.0:
        scale = 1000.0
    else:
        return None

    x1, y1, x2, y2 = (max(0.0, min(1.0, v / scale)) for v in vals)
    if x2 <= x1 or y2 <= y1:
        return None
    return (round(x1, 4), round(y1, 4), round(x2, 4), round(y2, 4))


def build_frame_analysis_prompt(
    timestamp_seconds: float,
    custom_prompt: str | None = None,
) -> str:
    base = (
        f"You are a marine biology video analyst inspecting a single underwater camera frame "
        f"captured at {timestamp_seconds:.1f}s.\n"
        "Identify and localize any visible marine animals (e.g. fish, octopus, crab, sea bream, "
        "starfish, jellyfish, crustacean, diver). Distinguish real animals from rocks, kelp, "
        "algae, turbine pillars, sediment, or empty turbid water.\n"
        "For each detected animal or tight school, estimate its bounding box in [x1, y1, x2, y2] "
        "using a 0 to 1000 integer coordinate grid (x1=left, y1=top, x2=right, y2=bottom).\n"
        "Respond ONLY with a raw JSON object (no markdown fences). Keep notes under 10 words and "
        "list at most 12 prominent detections matching this exact schema:\n"
        "{\n"
        '  "has_marine_life": true or false,\n'
        '  "summary": "One concise sentence describing the scene",\n'
        '  "detections": [\n'
        "    {\n"
        '      "species_label": "Common name",\n'
        '      "count": 1,\n'
        '      "bbox": [x1, y1, x2, y2],\n'
        '      "notes": "Brief location/behaviour"\n'
        "    }\n"
        "  ]\n"
        "}\n"
        "If the frame shows only empty water, seabed, rocks, or structures with no visible "
        'animals, set "has_marine_life": false and "detections": [].'
    )
    if custom_prompt and custom_prompt.strip():
        return f"{base}\n\nBiologist question about this frame: {custom_prompt.strip()}"
    return base


def _recover_truncated_json(candidate: str) -> dict[str, Any] | None:
    """Salvage complete detections if the model hit max_tokens mid-JSON."""
    start = candidate.find("{")
    if start == -1:
        return None
    snippet = candidate[start:]

    # Walk backwards over closing braces inside the detections array and close "]}".
    pos = len(snippet)
    while True:
        brace_idx = snippet.rfind("}", 0, pos)
        if brace_idx <= 0:
            break
        for suffix in ("]}", "}"):
            try:
                parsed = json.loads(snippet[: brace_idx + 1] + suffix)
                if isinstance(parsed, dict) and (
                    "has_marine_life" in parsed or "detections" in parsed
                ):
                    return parsed
            except json.JSONDecodeError:
                continue
        pos = brace_idx

    life_match = HAS_MARINE_LIFE_RE.search(snippet)
    summary_match = SUMMARY_FIELD_RE.search(snippet)
    if not life_match and not summary_match:
        return None

    salvaged_summary = ""
    if summary_match:
        try:
            salvaged_summary = json.loads(f'"{summary_match.group(1)}"')
        except json.JSONDecodeError:
            salvaged_summary = summary_match.group(1)

    return {
        "has_marine_life": bool(life_match and life_match.group(1).lower() == "true"),
        "summary": salvaged_summary,
        "detections": [],
    }


def _extract_json_object(raw_text: str) -> dict[str, Any] | None:
    cleaned = THINK_BLOCK_RE.sub("", raw_text).strip()
    fence_match = CODE_FENCE_RE.search(cleaned)
    if fence_match:
        cleaned = fence_match.group(1).strip()
    else:
        cleaned = OPEN_FENCE_RE.sub("", cleaned).strip()

    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass

    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end > start:
        try:
            parsed = json.loads(cleaned[start : end + 1])
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            pass

    return _recover_truncated_json(cleaned)


def parse_vision_response(raw_text: str) -> VisionFrameResult:
    extracted = _extract_json_object(raw_text)
    if extracted is None:
        cleaned_summary = THINK_BLOCK_RE.sub("", raw_text).strip()[:400]
        return VisionFrameResult(
            has_marine_life=False,
            summary=cleaned_summary or "Model returned an unparseable response.",
            detections=[],
            raw_output={"raw_text": raw_text},
        )

    try:
        validated = _ParsedVisionOutput.model_validate(extracted)
    except ValidationError:
        fallback_summary = str(extracted.get("summary") or raw_text)[:400]
        return VisionFrameResult(
            has_marine_life=bool(extracted.get("has_marine_life", False)),
            summary=fallback_summary,
            detections=[],
            raw_output=extracted,
        )

    detections = [
        DetectedSpecies(
            species_label=item.species_label.strip(),
            count=item.count,
            notes=item.notes.strip(),
            bbox=normalize_bbox(item.bbox),
        )
        for item in validated.detections
        if item.species_label.strip()
    ]
    has_marine_life = validated.has_marine_life or len(detections) > 0
    summary = validated.summary.strip() or (
        "Marine life detected." if has_marine_life else "Empty water."
    )
    return VisionFrameResult(
        has_marine_life=has_marine_life,
        summary=summary,
        detections=detections,
        raw_output=extracted,
    )
