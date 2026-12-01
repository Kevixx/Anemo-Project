from __future__ import annotations

from pathlib import Path
from uuid import uuid4

from fastapi.testclient import TestClient

from app.api.deps import (
    get_auth_provider,
    get_chat_client,
    get_frame_sampler,
    get_vision_analyzer,
)
from app.config import Settings
from app.main import create_app
from app.services.chat_service import extract_cited_timestamps
from tests.fakes import (
    FakeAuthProvider,
    FakeChatClient,
    FakeFrameSampler,
    FakeVisionAnalyzer,
)

AUTH_HEADERS = {"Authorization": f"Bearer {FakeAuthProvider.VALID_ACCESS_TOKEN}"}


def _build_client(tmp_path: Path, *, chat_client: FakeChatClient | None = None) -> TestClient:
    settings = Settings(
        database_url=f"sqlite:///{tmp_path / 'chat.db'}",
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
    app.dependency_overrides[get_chat_client] = lambda: chat_client or FakeChatClient()
    return TestClient(app)


def test_extract_cited_timestamps_parses_mmss_and_seconds_and_filters_bounds() -> None:
    text = (
        "Octopus appears at [00:04] and again at 00:08.5 (also noted at 4s and 99:00). "
        "Earlier empty water at [00:02]."
    )
    cited = extract_cited_timestamps(text, duration_seconds=12.0)
    assert cited == [4.0, 8.5, 2.0]


def test_chat_endpoint_requires_auth(tmp_path: Path) -> None:
    with _build_client(tmp_path) as client:
        res = client.post(f"/videos/{uuid4()}/chat", json={"question": "What species appeared?"})
        assert res.status_code == 401


def test_chat_persists_messages_cites_timestamps_and_restores_on_reload(tmp_path: Path) -> None:
    fake_chat = FakeChatClient()
    with _build_client(tmp_path, chat_client=fake_chat) as client:
        upload = client.post(
            "/videos",
            headers=AUTH_HEADERS,
            files={"file": ("harbour-01.mp4", b"fake-mp4-bytes", "video/mp4")},
        )
        assert upload.status_code == 201
        video_id = upload.json()["id"]

        analyze = client.post(f"/videos/{video_id}/analyze", headers=AUTH_HEADERS)
        assert analyze.status_code == 200

        chat_res = client.post(
            f"/videos/{video_id}/chat",
            headers=AUTH_HEADERS,
            json={"question": "When did an octopus appear?"},
        )
        assert chat_res.status_code == 201
        payload = chat_res.json()
        assert payload["user_message"]["role"] == "user"
        assert payload["user_message"]["content"] == "When did an octopus appear?"
        assert payload["assistant_message"]["role"] == "assistant"
        assert payload["assistant_message"]["cited_timestamps"] == [0.0, 4.0, 2.0]

        # Context sent to LLM includes scanned frames and species annotations
        assert "Octopus x1" in fake_chat.received_system_prompts[0]
        assert "[00:00]" in fake_chat.received_system_prompts[0]

        # Reloading GET /videos/{id} restores persisted chat history
        ws = client.get(f"/videos/{video_id}", headers=AUTH_HEADERS).json()
        assert len(ws["chat_messages"]) == 2
        assert ws["chat_messages"][0]["role"] == "user"
        assert ws["chat_messages"][1]["cited_timestamps"] == [0.0, 4.0, 2.0]


def test_chat_ml_failure_returns_502_and_does_not_save_orphan_message(tmp_path: Path) -> None:
    failing_chat = FakeChatClient(should_fail=True)
    with _build_client(tmp_path, chat_client=failing_chat) as client:
        upload = client.post(
            "/videos",
            headers=AUTH_HEADERS,
            files={"file": ("harbour-01.mp4", b"fake-mp4-bytes", "video/mp4")},
        )
        video_id = upload.json()["id"]

        res = client.post(
            f"/videos/{video_id}/chat",
            headers=AUTH_HEADERS,
            json={"question": "List all species seen"},
        )
        assert res.status_code == 502
        assert res.json()["code"] == "ml_inference_error"

        ws = client.get(f"/videos/{video_id}", headers=AUTH_HEADERS).json()
        assert ws["chat_messages"] == []
