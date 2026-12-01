from __future__ import annotations

import asyncio
from pathlib import Path
from uuid import uuid4

from fastapi.testclient import TestClient

from app.api.deps import get_auth_provider, get_frame_sampler, get_vision_analyzer
from app.config import Settings
from app.infrastructure.video.frame_sampler import FfmpegFrameSampler
from app.main import create_app
from tests.fakes import FakeAuthProvider, FakeFrameSampler, FakeVisionAnalyzer

AUTH_HEADERS = {"Authorization": f"Bearer {FakeAuthProvider.VALID_ACCESS_TOKEN}"}


def _build_client(tmp_path: Path) -> TestClient:
    settings = Settings(
        database_url=f"sqlite:///{tmp_path / 'analysis.db'}",
        storage_backend="local",
        supabase_url="",
        supabase_service_key="",
        local_upload_dir=tmp_path / "uploads",
        public_api_base_url="http://testserver",
    )
    app = create_app(settings)
    app.dependency_overrides[get_auth_provider] = lambda: FakeAuthProvider()
    app.dependency_overrides[get_frame_sampler] = lambda: FakeFrameSampler([0.0, 2.0, 4.0])
    app.dependency_overrides[get_vision_analyzer] = lambda: FakeVisionAnalyzer()
    return TestClient(app)


def test_analyze_endpoint_requires_auth(tmp_path: Path) -> None:
    with _build_client(tmp_path) as client:
        res = client.post(f"/videos/{uuid4()}/analyze", json={"interval_seconds": 2.0})
        assert res.status_code == 401


def test_analyze_endpoint_persists_frames_and_restores_on_reload(tmp_path: Path) -> None:
    with _build_client(tmp_path) as client:
        upload_res = client.post(
            "/videos",
            headers=AUTH_HEADERS,
            files={"file": ("harbour-01.mp4", b"fake-mp4-bytes", "video/mp4")},
        )
        assert upload_res.status_code == 201
        video_id = upload_res.json()["id"]

        analyze_res = client.post(
            f"/videos/{video_id}/analyze",
            headers=AUTH_HEADERS,
            json={"interval_seconds": 2.0, "max_frames": 6},
        )
        assert analyze_res.status_code == 200
        body = analyze_res.json()
        assert body["video"]["status"] == "ready"
        assert body["frames_scanned"] == 3
        assert body["active_frames_count"] == 2
        assert body["empty_frames_count"] == 1
        assert len(body["frame_analyses"]) == 3
        assert len(body["annotations"]) == 4

        # Reloading GET /videos/{id} restores everything without re-running ML
        reload_res = client.get(f"/videos/{video_id}", headers=AUTH_HEADERS)
        assert reload_res.status_code == 200
        ws = reload_res.json()
        assert ws["video"]["status"] == "ready"
        assert len(ws["frame_analyses"]) == 3
        assert len(ws["annotations"]) == 4


def test_inspect_frame_endpoint_persists_finding_with_custom_prompt(tmp_path: Path) -> None:
    with _build_client(tmp_path) as client:
        upload_res = client.post(
            "/videos",
            headers=AUTH_HEADERS,
            files={"file": ("harbour-01.mp4", b"fake-mp4-bytes", "video/mp4")},
        )
        video_id = upload_res.json()["id"]

        res = client.post(
            f"/videos/{video_id}/inspect-frame",
            headers=AUTH_HEADERS,
            json={"timestamp_seconds": 3.45, "prompt": "Is that an octopus near the rock?"},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["video"]["status"] == "ready"
        assert body["frame_analysis"]["timestamp_seconds"] == 3.45
        assert body["frame_analysis"]["raw_model_output"]["inspection_mode"] == "single_frame"
        assert (
            body["frame_analysis"]["raw_model_output"]["custom_prompt"]
            == "Is that an octopus near the rock?"
        )
        assert len(body["new_annotations"]) == 2
        assert all(item["source"] == "frame_inspect" for item in body["new_annotations"])

        ws = client.get(f"/videos/{video_id}", headers=AUTH_HEADERS).json()
        assert len(ws["frame_analyses"]) == 1
        assert len(ws["annotations"]) == 2

        # Biologist adds a missing species directly onto the inspected frame
        frame_id = body["frame_analysis"]["id"]
        add_res = client.post(
            f"/videos/{video_id}/annotations/batch",
            headers=AUTH_HEADERS,
            json={
                "frame_analysis_id": frame_id,
                "timestamp_seconds": 3.45,
                "notes": "Added crab on rock",
                "sightings": [
                    {"species_label": "Crab", "count": 1, "bbox": [0.4, 0.5, 0.6, 0.75]}
                ],
            },
        )
        assert add_res.status_code == 201
        assert add_res.json()[0]["frame_analysis_id"] == frame_id
        assert add_res.json()[0]["bbox"] == [0.4, 0.5, 0.6, 0.75]


def test_ffmpeg_frame_sampler_on_real_sample_clip() -> None:
    samples = sorted(Path("../clips").rglob("*.mp4"))
    if not samples:
        return
    sampler = FfmpegFrameSampler()
    frames = asyncio.run(
        sampler.sample_frames(
            video_bytes=samples[0].read_bytes(),
            suffix=".mp4",
            interval_seconds=2.0,
            max_frames=4,
        )
    )
    assert 1 <= len(frames) <= 4
    assert all(frame.jpeg_bytes.startswith(b"\xff\xd8") for frame in frames)
