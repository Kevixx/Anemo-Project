from __future__ import annotations

from app.infrastructure.ml.vision_parser import (
    build_frame_analysis_prompt,
    normalize_bbox,
    parse_vision_response,
)


def test_parse_clean_json_with_multiple_species_and_bboxes() -> None:
    raw = """
    {
      "has_marine_life": true,
      "summary": "Octopus resting near rocks with three small fish.",
      "detections": [
        {
          "species_label": "Common Octopus",
          "count": 1,
          "bbox": [350, 480, 560, 840],
          "notes": "Bottom center"
        },
        {
          "species_label": "Sea Bream",
          "count": 3,
          "bbox": [120, 260, 380, 540],
          "notes": "Swimming left"
        }
      ]
    }
    """
    result = parse_vision_response(raw)

    assert result.has_marine_life is True
    assert len(result.detections) == 2
    assert result.detections[0].species_label == "Common Octopus"
    assert result.detections[0].bbox == (0.35, 0.48, 0.56, 0.84)
    assert result.detections[1].count == 3
    assert result.detections[1].bbox == (0.12, 0.26, 0.38, 0.54)


def test_normalize_bbox_supports_multiple_scales_and_rejects_invalid() -> None:
    assert normalize_bbox([0.1, 0.2, 0.5, 0.8]) == (0.1, 0.2, 0.5, 0.8)
    assert normalize_bbox([10, 20, 50, 80]) == (0.1, 0.2, 0.5, 0.8)
    assert normalize_bbox([100, 200, 500, 800]) == (0.1, 0.2, 0.5, 0.8)
    assert normalize_bbox([500, 200, 100, 800]) is None
    assert normalize_bbox([10, 20, 30]) is None


def test_parse_strips_think_tags_and_markdown_fences() -> None:
    raw = """
    <think>Looking closely at the seabed... there is only sediment and open water.</think>
    ```json
    {
      "has_marine_life": false,
      "summary": "Empty turbid water with no visible animals.",
      "detections": []
    }
    ```
    """
    result = parse_vision_response(raw)

    assert result.has_marine_life is False
    assert result.detections == []
    assert "Empty turbid water" in result.summary


def test_parse_handles_malformed_non_json_gracefully() -> None:
    raw = "<think>reasoning</think>I could not clearly see any fish due to heavy turbidity."
    result = parse_vision_response(raw)

    assert result.has_marine_life is False
    assert result.detections == []
    assert "heavy turbidity" in result.summary


def test_build_prompt_includes_timestamp_and_optional_question() -> None:
    prompt = build_frame_analysis_prompt(4.5, "Is that a crab or a rock?")
    assert "4.5s" in prompt
    assert "Is that a crab or a rock?" in prompt


def test_parse_recovers_truncated_json_with_unclosed_code_fence() -> None:
    raw = (
        '```json { "has_marine_life": true, '
        '"summary": "Several fish are swimming near rocky structures.", '
        '"detections": [ '
        '{ "species_label": "fish", "count": 1, "bbox": [465, 354, 794, 652], '
        '"notes": "Large fish swimming towards camera" }, '
        '{ "species_label": "fish", "count": 1,'
    )
    result = parse_vision_response(raw)

    assert result.has_marine_life is True
    assert result.summary == "Several fish are swimming near rocky structures."
    assert len(result.detections) == 1
    assert result.detections[0].species_label == "fish"
    assert result.detections[0].bbox == (0.465, 0.354, 0.794, 0.652)
