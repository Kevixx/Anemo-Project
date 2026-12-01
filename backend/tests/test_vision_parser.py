from __future__ import annotations

from app.infrastructure.ml.vision_parser import (
    build_frame_analysis_prompt,
    parse_vision_response,
)


def test_parse_clean_json_with_multiple_species() -> None:
    raw = """
    {
      "has_marine_life": true,
      "summary": "Octopus resting near rocks with three small fish.",
      "detections": [
        {"species_label": "Common Octopus", "count": 1, "notes": "Bottom center"},
        {"species_label": "Sea Bream", "count": 3, "notes": "Swimming left"}
      ]
    }
    """
    result = parse_vision_response(raw)

    assert result.has_marine_life is True
    assert len(result.detections) == 2
    assert result.detections[0].species_label == "Common Octopus"
    assert result.detections[1].count == 3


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
