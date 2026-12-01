from __future__ import annotations

from pathlib import Path
from uuid import uuid4

from fastapi.testclient import TestClient

from app.api.deps import get_auth_provider, get_video_splitter
from app.config import Settings
from app.main import create_app
from tests.fakes import FakeAuthProvider, FakeVideoSplitter

AUTH_HEADERS = {"Authorization": f"Bearer {FakeAuthProvider.VALID_ACCESS_TOKEN}"}


def _build_client(
    tmp_path: Path,
    *,
    max_upload_size_mb: int = 500,
    split_threshold_mb: int = 50,
    splitter: FakeVideoSplitter | None = None,
) -> TestClient:
    settings = Settings(
        database_url=f"sqlite:///{tmp_path / 'test.db'}",
        storage_backend="local",
        supabase_url="",
        supabase_service_key="",
        local_upload_dir=tmp_path / "uploads",
        public_api_base_url="http://testserver",
        max_upload_size_mb=max_upload_size_mb,
        split_threshold_mb=split_threshold_mb,
    )
    app = create_app(settings)
    app.dependency_overrides[get_auth_provider] = lambda: FakeAuthProvider()
    if splitter is not None:
        app.dependency_overrides[get_video_splitter] = lambda: splitter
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


def test_upload_splits_video_over_threshold_into_grouped_parts(tmp_path: Path) -> None:
    with _build_client(
        tmp_path,
        max_upload_size_mb=10,
        split_threshold_mb=1,
        splitter=FakeVideoSplitter(part_count=3),
    ) as client:
        large_bytes = b"0" * (1024 * 1024 + 100)
        res = client.post(
            "/videos",
            headers=AUTH_HEADERS,
            files={"file": ("harbour-long.mp4", large_bytes, "video/mp4")},
        )
        assert res.status_code == 201
        part1 = res.json()
        assert part1["group_id"] is not None
        assert part1["group_name"] == "harbour-long.mp4"
        assert part1["part_number"] == 1
        assert part1["total_parts"] == 3
        assert part1["filename"] == "harbour-long (Part 1/3).mp4"

        listed = client.get("/videos", headers=AUTH_HEADERS).json()
        assert len(listed) == 3
        assert {item["group_id"] for item in listed} == {part1["group_id"]}
        assert sorted(item["part_number"] for item in listed) == [1, 2, 3]


def test_get_unknown_video_returns_404_error_envelope(tmp_path: Path) -> None:
    with _build_client(tmp_path) as client:
        response = client.get(f"/videos/{uuid4()}", headers=AUTH_HEADERS)
        assert response.status_code == 404
        assert response.json()["code"] == "video_not_found"


def test_create_annotations_and_restore_sorted_timeline_events(tmp_path: Path) -> None:
    with _build_client(tmp_path) as client:
        upload_res = client.post(
            "/videos",
            headers=AUTH_HEADERS,
            files={"file": ("harbour-01.mp4", b"fake-mp4", "video/mp4")},
        )
        video_id = upload_res.json()["id"]

        late_res = client.post(
            f"/videos/{video_id}/annotations",
            headers=AUTH_HEADERS,
            json={
                "timestamp_seconds": 6.5,
                "species_label": "Common Octopus",
                "count": 1,
                "notes": "Emerges from crevice",
            },
        )
        assert late_res.status_code == 201
        assert late_res.json()["status"] == "verified"
        assert late_res.json()["source"] == "biologist"

        early_res = client.post(
            f"/videos/{video_id}/annotations",
            headers=AUTH_HEADERS,
            json={
                "timestamp_seconds": 2.0,
                "species_label": "Sea Bream",
                "count": 4,
                "notes": "School crossing left to right",
            },
        )
        assert early_res.status_code == 201

        workspace_res = client.get(f"/videos/{video_id}", headers=AUTH_HEADERS)
        assert workspace_res.status_code == 200
        annotations = workspace_res.json()["annotations"]
        assert len(annotations) == 2
        assert [item["timestamp_seconds"] for item in annotations] == [2.0, 6.5]
        assert annotations[0]["species_label"] == "Sea Bream"
        assert annotations[1]["species_label"] == "Common Octopus"


def test_create_annotation_for_missing_video_returns_404(tmp_path: Path) -> None:
    with _build_client(tmp_path) as client:
        res = client.post(
            f"/videos/{uuid4()}/annotations",
            headers=AUTH_HEADERS,
            json={"timestamp_seconds": 1.0, "species_label": "Crab", "count": 1},
        )
        assert res.status_code == 404
        assert res.json()["code"] == "video_not_found"


def test_create_multi_species_annotations_batch_at_same_timestamp(tmp_path: Path) -> None:
    with _build_client(tmp_path) as client:
        upload_res = client.post(
            "/videos",
            headers=AUTH_HEADERS,
            files={"file": ("harbour-01.mp4", b"fake-mp4", "video/mp4")},
        )
        video_id = upload_res.json()["id"]

        batch_res = client.post(
            f"/videos/{video_id}/annotations/batch",
            headers=AUTH_HEADERS,
            json={
                "timestamp_seconds": 3.25,
                "notes": "Around the center rock",
                "sightings": [
                    {"species_label": "Octopus", "count": 1, "bbox": [0.2, 0.3, 0.55, 0.75]},
                    {"species_label": "Fish", "count": 3},
                ],
            },
        )
        assert batch_res.status_code == 201
        created = batch_res.json()
        assert len(created) == 2
        assert {item["species_label"]: item["count"] for item in created} == {
            "Octopus": 1,
            "Fish": 3,
        }
        oct_item = next(item for item in created if item["species_label"] == "Octopus")
        assert oct_item["bbox"] == [0.2, 0.3, 0.55, 0.75]
        assert all(item["timestamp_seconds"] == 3.25 for item in created)

        patch_res = client.patch(
            f"/annotations/{oct_item['id']}",
            headers=AUTH_HEADERS,
            json={"bbox": [0.25, 0.35, 0.6, 0.8]},
        )
        assert patch_res.status_code == 200
        assert patch_res.json()["bbox"] == [0.25, 0.35, 0.6, 0.8]

        workspace_res = client.get(f"/videos/{video_id}", headers=AUTH_HEADERS)
        reloaded = workspace_res.json()["annotations"]
        assert len(reloaded) == 2
        reloaded_oct = next(item for item in reloaded if item["id"] == oct_item["id"])
        assert reloaded_oct["bbox"] == [0.25, 0.35, 0.6, 0.8]


def test_delete_annotation_and_delete_video_cascade(tmp_path: Path) -> None:
    with _build_client(tmp_path) as client:
        upload_res = client.post(
            "/videos",
            headers=AUTH_HEADERS,
            files={"file": ("harbour-01.mp4", b"fake-mp4", "video/mp4")},
        )
        uploaded = upload_res.json()
        video_id = uploaded["id"]

        batch_res = client.post(
            f"/videos/{video_id}/annotations/batch",
            headers=AUTH_HEADERS,
            json={
                "timestamp_seconds": 3.0,
                "notes": "Test",
                "sightings": [
                    {"species_label": "Octopus", "count": 1},
                    {"species_label": "Fish", "count": 3},
                ],
            },
        )
        annotations = batch_res.json()
        first_ann_id = annotations[0]["id"]

        del_ann = client.delete(f"/annotations/{first_ann_id}", headers=AUTH_HEADERS)
        assert del_ann.status_code == 204
        missing_ann = client.delete(f"/annotations/{first_ann_id}", headers=AUTH_HEADERS)
        assert missing_ann.status_code == 404

        ws_after_ann = client.get(f"/videos/{video_id}", headers=AUTH_HEADERS).json()
        assert len(ws_after_ann["annotations"]) == 1

        del_vid = client.delete(f"/videos/{video_id}", headers=AUTH_HEADERS)
        assert del_vid.status_code == 204
        assert client.get(f"/videos/{video_id}", headers=AUTH_HEADERS).status_code == 404
        assert client.get("/videos", headers=AUTH_HEADERS).json() == []
        assert client.delete(f"/videos/{video_id}", headers=AUTH_HEADERS).status_code == 404


def test_create_segment_annotations_and_reject_invalid_range(tmp_path: Path) -> None:
    with _build_client(tmp_path) as client:
        upload_res = client.post(
            "/videos",
            headers=AUTH_HEADERS,
            files={"file": ("harbour-01.mp4", b"fake-mp4", "video/mp4")},
        )
        video_id = upload_res.json()["id"]

        seg_res = client.post(
            f"/videos/{video_id}/annotations/batch",
            headers=AUTH_HEADERS,
            json={
                "timestamp_seconds": 0.5,
                "end_timestamp_seconds": 6.2,
                "notes": "Octopus visible across rocks",
                "sightings": [
                    {"species_label": "Octopus", "count": 1},
                    {"species_label": "Fish", "count": 3},
                ],
            },
        )
        assert seg_res.status_code == 201
        items = seg_res.json()
        assert len(items) == 2
        assert all(item["timestamp_seconds"] == 0.5 for item in items)
        assert all(item["end_timestamp_seconds"] == 6.2 for item in items)

        bad_res = client.post(
            f"/videos/{video_id}/annotations/batch",
            headers=AUTH_HEADERS,
            json={
                "timestamp_seconds": 5.0,
                "end_timestamp_seconds": 2.0,
                "sightings": [{"species_label": "Fish", "count": 1}],
            },
        )
        assert bad_res.status_code == 422

        ann_id = items[0]["id"]
        patch_res = client.patch(
            f"/annotations/{ann_id}",
            headers=AUTH_HEADERS,
            json={
                "species_label": "Common Octopus",
                "count": 2,
                "timestamp_seconds": 1.0,
                "end_timestamp_seconds": 7.0,
                "notes": "Updated observation",
            },
        )
        assert patch_res.status_code == 200
        patched = patch_res.json()
        assert patched["species_label"] == "Common Octopus"
        assert patched["count"] == 2
        assert patched["timestamp_seconds"] == 1.0
        assert patched["end_timestamp_seconds"] == 7.0
        assert patched["notes"] == "Updated observation"

        clear_end_res = client.patch(
            f"/annotations/{ann_id}",
            headers=AUTH_HEADERS,
            json={"clear_end_timestamp": True},
        )
        assert clear_end_res.status_code == 200
        assert clear_end_res.json()["end_timestamp_seconds"] is None


def test_patch_annotation_updates_status_and_multi_bboxes_and_handles_missing(
    tmp_path: Path,
) -> None:
    with _build_client(tmp_path) as client:
        upload_res = client.post(
            "/videos",
            headers=AUTH_HEADERS,
            files={"file": ("harbour-02.mp4", b"fake-mp4", "video/mp4")},
        )
        video_id = upload_res.json()["id"]

        created = client.post(
            f"/videos/{video_id}/annotations/batch",
            headers=AUTH_HEADERS,
            json={
                "timestamp_seconds": 3.5,
                "sightings": [
                    {
                        "species_label": "fish",
                        "count": 2,
                        "bboxes": [[0.1, 0.2, 0.3, 0.4], [0.5, 0.5, 0.7, 0.8]],
                    }
                ],
            },
        )
        assert created.status_code == 201
        ann = created.json()[0]
        ann_id = ann["id"]
        assert len(ann["bboxes"]) == 2
        assert ann["bbox"] == [0.1, 0.2, 0.3, 0.4]

        # Dismiss as false positive, then restore and verify
        dismissed = client.patch(
            f"/annotations/{ann_id}",
            headers=AUTH_HEADERS,
            json={"status": "false_positive"},
        )
        assert dismissed.status_code == 200
        assert dismissed.json()["status"] == "false_positive"

        verified = client.patch(
            f"/annotations/{ann_id}",
            headers=AUTH_HEADERS,
            json={
                "status": "verified",
                "count": 1,
                "bboxes": [[0.15, 0.25, 0.35, 0.45]],
            },
        )
        assert verified.status_code == 200
        verified_body = verified.json()
        assert verified_body["status"] == "verified"
        assert verified_body["count"] == 1
        assert verified_body["bboxes"] == [[0.15, 0.25, 0.35, 0.45]]
        assert verified_body["bbox"] == [0.15, 0.25, 0.35, 0.45]

        cleared = client.patch(
            f"/annotations/{ann_id}",
            headers=AUTH_HEADERS,
            json={"clear_bbox": True},
        )
        assert cleared.status_code == 200
        assert cleared.json()["bbox"] is None
        assert cleared.json()["bboxes"] == []

        missing = client.patch(
            f"/annotations/{uuid4()}",
            headers=AUTH_HEADERS,
            json={"status": "verified"},
        )
        assert missing.status_code == 404
        assert missing.json()["code"] == "annotation_not_found"
