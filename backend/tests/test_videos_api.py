from __future__ import annotations

from pathlib import Path
from uuid import uuid4

from fastapi.testclient import TestClient

from app.api.deps import get_auth_provider
from app.config import Settings
from app.main import create_app
from tests.fakes import FakeAuthProvider

AUTH_HEADERS = {"Authorization": f"Bearer {FakeAuthProvider.VALID_ACCESS_TOKEN}"}


def _build_client(tmp_path: Path, *, max_upload_size_mb: int = 50) -> TestClient:
    settings = Settings(
        database_url=f"sqlite:///{tmp_path / 'test.db'}",
        storage_backend="local",
        supabase_url="",
        supabase_service_key="",
        local_upload_dir=tmp_path / "uploads",
        public_api_base_url="http://testserver",
        max_upload_size_mb=max_upload_size_mb,
    )
    app = create_app(settings)
    app.dependency_overrides[get_auth_provider] = lambda: FakeAuthProvider()
    return TestClient(app)


def test_video_endpoints_require_bearer_jwt(tmp_path: Path) -> None:
    with _build_client(tmp_path) as client:
        assert client.get("/videos").status_code == 401
        assert client.get(f"/videos/{uuid4()}").status_code == 401
        upload_res = client.post(
            "/videos",
            files={"file": ("harbour-01.mp4", b"fake-mp4-content", "video/mp4")},
        )
        assert upload_res.status_code == 401
        assert upload_res.json()["code"] == "unauthorized"


def test_upload_list_and_restore_video_workspace(tmp_path: Path) -> None:
    with _build_client(tmp_path) as client:
        upload_response = client.post(
            "/videos",
            headers=AUTH_HEADERS,
            files={"file": ("harbour-01.mp4", b"fake-mp4-content", "video/mp4")},
        )
        assert upload_response.status_code == 201
        uploaded = upload_response.json()
        assert uploaded["filename"] == "harbour-01.mp4"
        assert uploaded["status"] == "uploaded"
        assert uploaded["video_url"].startswith("http://testserver/media/")

        video_id = uploaded["id"]
        workspace_response = client.get(f"/videos/{video_id}", headers=AUTH_HEADERS)
        assert workspace_response.status_code == 200
        workspace = workspace_response.json()
        assert workspace["video"]["id"] == video_id
        assert workspace["frame_analyses"] == []
        assert workspace["annotations"] == []
        assert workspace["chat_messages"] == []

        list_response = client.get("/videos", headers=AUTH_HEADERS)
        assert list_response.status_code == 200
        assert len(list_response.json()) == 1
        assert list_response.json()[0]["id"] == video_id

        media_path = uploaded["video_url"].removeprefix("http://testserver")
        media_response = client.get(media_path)
        assert media_response.status_code == 200
        assert media_response.content == b"fake-mp4-content"


def test_upload_rejects_unsupported_file_with_error_envelope(tmp_path: Path) -> None:
    with _build_client(tmp_path) as client:
        response = client.post(
            "/videos",
            headers=AUTH_HEADERS,
            files={"file": ("clip.avi", b"avi-bytes", "video/x-msvideo")},
        )
        assert response.status_code == 400
        body = response.json()
        assert body["code"] == "invalid_video_format"
        assert ".mp4" in body["detail"]


def test_upload_rejects_oversized_file_with_413(tmp_path: Path) -> None:
    with _build_client(tmp_path, max_upload_size_mb=1) as client:
        oversized = b"0" * (1024 * 1024 + 10)
        response = client.post(
            "/videos",
            headers=AUTH_HEADERS,
            files={"file": ("too-big.mp4", oversized, "video/mp4")},
        )
        assert response.status_code == 413
        body = response.json()
        assert body["code"] == "file_too_large"


def test_get_unknown_video_returns_404_error_envelope(tmp_path: Path) -> None:
    with _build_client(tmp_path) as client:
        response = client.get(f"/videos/{uuid4()}", headers=AUTH_HEADERS)
        assert response.status_code == 404
        assert response.json()["code"] == "video_not_found"
