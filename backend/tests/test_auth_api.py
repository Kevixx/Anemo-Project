from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.api.deps import get_auth_provider
from app.config import Settings
from app.main import create_app
from tests.fakes import FakeAuthProvider


def _build_client(tmp_path: Path) -> TestClient:
    settings = Settings(
        database_url=f"sqlite:///{tmp_path / 'auth.db'}",
        storage_backend="local",
        supabase_url="",
        supabase_service_key="",
        local_upload_dir=tmp_path / "uploads",
    )
    app = create_app(settings)
    app.dependency_overrides[get_auth_provider] = lambda: FakeAuthProvider()
    return TestClient(app)


def test_login_and_me_succeed_with_valid_credentials(tmp_path: Path) -> None:
    with _build_client(tmp_path) as client:
        login_res = client.post(
            "/auth/login",
            json={
                "email": FakeAuthProvider.VALID_EMAIL,
                "password": FakeAuthProvider.VALID_PASSWORD,
            },
        )
        assert login_res.status_code == 200
        session = login_res.json()
        assert session["access_token"] == FakeAuthProvider.VALID_ACCESS_TOKEN
        assert session["user"]["email"] == FakeAuthProvider.VALID_EMAIL

        me_res = client.get(
            "/auth/me",
            headers={"Authorization": f"Bearer {session['access_token']}"},
        )
        assert me_res.status_code == 200
        assert me_res.json()["email"] == FakeAuthProvider.VALID_EMAIL


def test_login_rejects_invalid_credentials(tmp_path: Path) -> None:
    with _build_client(tmp_path) as client:
        res = client.post(
            "/auth/login",
            json={"email": FakeAuthProvider.VALID_EMAIL, "password": "wrong"},
        )
        assert res.status_code == 401
        assert res.json()["code"] == "unauthorized"


def test_refresh_returns_new_access_token(tmp_path: Path) -> None:
    with _build_client(tmp_path) as client:
        res = client.post(
            "/auth/refresh",
            json={"refresh_token": FakeAuthProvider.VALID_REFRESH_TOKEN},
        )
        assert res.status_code == 200
        assert res.json()["access_token"] == "refreshed-jwt-access-token"


def test_me_rejects_missing_or_invalid_token(tmp_path: Path) -> None:
    with _build_client(tmp_path) as client:
        assert client.get("/auth/me").status_code == 401
        res = client.get("/auth/me", headers={"Authorization": "Bearer bad-token"})
        assert res.status_code == 401
