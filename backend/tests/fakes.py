from __future__ import annotations

from dataclasses import replace
from uuid import UUID

from app.domain.entities import (
    AnnotationRecord,
    AuthenticatedUser,
    AuthSession,
    DetectedSpecies,
    FrameAnalysisRecord,
    SampledFrame,
    VideoChunk,
    VideoRecord,
    VisionFrameResult,
)
from app.domain.enums import AnnotationSource, VideoStatus
from app.exceptions import AuthenticationError, MLInferenceError, StorageError


class FakeAuthProvider:
    VALID_EMAIL = "biologist@anemo.test"
    VALID_PASSWORD = "correct-password"
    VALID_ACCESS_TOKEN = "fake-jwt-access-token"
    VALID_REFRESH_TOKEN = "fake-refresh-token"
    USER = AuthenticatedUser(id="user-123", email=VALID_EMAIL)

    async def sign_in_with_password(self, *, email: str, password: str) -> AuthSession:
        if email != self.VALID_EMAIL or password != self.VALID_PASSWORD:
            raise AuthenticationError("Invalid email or password.")
        return AuthSession(
            access_token=self.VALID_ACCESS_TOKEN,
            refresh_token=self.VALID_REFRESH_TOKEN,
            expires_in=3600,
            user=self.USER,
        )

    async def refresh_session(self, *, refresh_token: str) -> AuthSession:
        if refresh_token != self.VALID_REFRESH_TOKEN:
            raise AuthenticationError("Session expired. Please sign in again.")
        return AuthSession(
            access_token="refreshed-jwt-access-token",
            refresh_token=self.VALID_REFRESH_TOKEN,
            expires_in=3600,
            user=self.USER,
        )

    async def verify_access_token(self, access_token: str) -> AuthenticatedUser:
        if access_token not in (self.VALID_ACCESS_TOKEN, "refreshed-jwt-access-token"):
            raise AuthenticationError("Session expired or invalid token. Please sign in again.")
        return self.USER


class InMemoryVideoRepository:
    def __init__(self) -> None:
        self._records: dict[UUID, VideoRecord] = {}

    def create(self, record: VideoRecord) -> VideoRecord:
        self._records[record.id] = record
        return record

    def get_by_id(self, video_id: UUID) -> VideoRecord | None:
        return self._records.get(video_id)

    def list_all(self) -> list[VideoRecord]:
        return sorted(
            self._records.values(),
            key=lambda item: item.created_at,
            reverse=True,
        )

    def update_status(self, video_id: UUID, status: VideoStatus) -> VideoRecord | None:
        existing = self._records.get(video_id)
        if existing is None:
            return None
        updated = replace(existing, status=status)
        self._records[video_id] = updated
        return updated

    def delete(self, video_id: UUID) -> bool:
        return self._records.pop(video_id, None) is not None


class InMemoryFrameAnalysisRepository:
    def __init__(self) -> None:
        self._records: list[FrameAnalysisRecord] = []

    def create_many(self, records: list[FrameAnalysisRecord]) -> list[FrameAnalysisRecord]:
        self._records.extend(records)
        return list(records)

    def list_by_video_id(self, video_id: UUID) -> list[FrameAnalysisRecord]:
        return sorted(
            [item for item in self._records if item.video_id == video_id],
            key=lambda item: item.timestamp_seconds,
        )

    def delete_by_video_id(self, video_id: UUID) -> None:
        self._records = [item for item in self._records if item.video_id != video_id]


class InMemoryAnnotationRepository:
    def __init__(self) -> None:
        self._records: dict[UUID, AnnotationRecord] = {}

    def create(self, record: AnnotationRecord) -> AnnotationRecord:
        self._records[record.id] = record
        return record

    def create_many(self, records: list[AnnotationRecord]) -> list[AnnotationRecord]:
        for record in records:
            self._records[record.id] = record
        return list(records)

    def get_by_id(self, annotation_id: UUID) -> AnnotationRecord | None:
        return self._records.get(annotation_id)

    def update(self, record: AnnotationRecord) -> AnnotationRecord:
        self._records[record.id] = record
        return record

    def list_by_video_id(self, video_id: UUID) -> list[AnnotationRecord]:
        return sorted(
            [item for item in self._records.values() if item.video_id == video_id],
            key=lambda item: item.timestamp_seconds,
        )

    def delete(self, annotation_id: UUID) -> bool:
        return self._records.pop(annotation_id, None) is not None

    def delete_auto_scan_by_video_id(self, video_id: UUID) -> None:
        self._records = {
            ann_id: item
            for ann_id, item in self._records.items()
            if not (item.video_id == video_id and item.source == AnnotationSource.AUTO_SCAN)
        }


class InMemoryVideoStorage:
    def __init__(self, *, should_fail: bool = False) -> None:
        self.should_fail = should_fail
        self.stored_objects: dict[str, bytes] = {}
        self.content_types: dict[str, str] = {}

    async def upload_video(
        self,
        *,
        object_key: str,
        content: bytes,
        content_type: str,
    ) -> str:
        if self.should_fail:
            raise StorageError("Simulated upstream storage outage.")
        self.stored_objects[object_key] = content
        self.content_types[object_key] = content_type
        return object_key

    async def resolve_playback_url(self, stored_ref: str) -> str:
        return f"https://storage.test/signed/{stored_ref}?token=signed123"

    async def download_video(self, stored_ref: str) -> bytes:
        if stored_ref not in self.stored_objects:
            raise StorageError("Stored video not found.")
        return self.stored_objects[stored_ref]

    async def delete_video(self, stored_ref: str) -> None:
        self.stored_objects.pop(stored_ref, None)


class FakeDurationProber:
    def __init__(self, duration_seconds: float | None = 12.5) -> None:
        self._duration_seconds = duration_seconds

    async def probe_duration_seconds(self, content: bytes, suffix: str) -> float | None:
        del content, suffix
        return self._duration_seconds


class FakeVideoSplitter:
    def __init__(self, part_count: int = 2) -> None:
        self._part_count = part_count

    async def split_video(
        self,
        *,
        content: bytes,
        suffix: str,
        target_chunk_bytes: int,
    ) -> list[VideoChunk]:
        del suffix, target_chunk_bytes
        chunk_len = max(1, len(content) // self._part_count)
        return [
            VideoChunk(
                part_number=i + 1,
                content=content[i * chunk_len : (i + 1) * chunk_len] or b"part",
                duration_seconds=30.0,
            )
            for i in range(self._part_count)
        ]


class FakeFrameSampler:
    def __init__(self, timestamps: list[float] | None = None) -> None:
        self._base_timestamps = timestamps or [0.0, 2.0, 4.0]
        self.received_offsets: list[float] = []

    async def sample_frames(
        self,
        *,
        video_bytes: bytes,
        suffix: str,
        interval_seconds: float,
        max_frames: int,
        offset_seconds: float = 0.0,
        exclude_timestamps: list[float] | None = None,
    ) -> list[SampledFrame]:
        del video_bytes, suffix, interval_seconds
        self.received_offsets.append(offset_seconds)
        excluded = exclude_timestamps or []
        shifted = [round(ts + offset_seconds, 2) for ts in self._base_timestamps[:max_frames]]
        return [
            SampledFrame(timestamp_seconds=ts, jpeg_bytes=b"\xff\xd8\xff-fake-jpeg")
            for ts in shifted
            if all(abs(ts - existing) >= 0.18 for existing in excluded)
        ]

    async def extract_single_frame(
        self,
        *,
        video_bytes: bytes,
        suffix: str,
        timestamp_seconds: float,
    ) -> SampledFrame:
        del video_bytes, suffix
        return SampledFrame(
            timestamp_seconds=round(max(0.0, timestamp_seconds), 2),
            jpeg_bytes=b"\xff\xd8\xff-single-frame",
        )


class FakeVisionAnalyzer:
    def __init__(self, *, should_fail: bool = False) -> None:
        self.should_fail = should_fail
        self.calls: list[float] = []
        self.custom_prompts: list[str | None] = []

    async def analyze_frame(
        self,
        *,
        jpeg_bytes: bytes,
        timestamp_seconds: float,
        custom_prompt: str | None = None,
    ) -> VisionFrameResult:
        del jpeg_bytes
        self.calls.append(timestamp_seconds)
        self.custom_prompts.append(custom_prompt)
        if self.should_fail:
            raise MLInferenceError("Simulated Featherless.ai timeout.")
        if timestamp_seconds == 2.0:
            return VisionFrameResult(
                has_marine_life=False,
                summary="Turbid open water with no visible marine animals.",
                detections=[],
                raw_output={"has_marine_life": False},
            )
        return VisionFrameResult(
            has_marine_life=True,
            summary="An octopus and three fish swimming near harbour rocks.",
            detections=[
                DetectedSpecies(
                    species_label="Octopus",
                    count=1,
                    notes="Center rock",
                    bbox=(0.35, 0.48, 0.56, 0.84),
                ),
                DetectedSpecies(
                    species_label="Sea Bream",
                    count=3,
                    notes="Midground",
                    bbox=(0.12, 0.26, 0.38, 0.54),
                ),
            ],
            raw_output={"has_marine_life": True},
        )


class FakeChatClient:
    def __init__(self, *, should_fail: bool = False) -> None:
        self.should_fail = should_fail
        self.received_system_prompts: list[str] = []
        self.received_messages: list[list[dict[str, str]]] = []

    async def answer_question(
        self,
        *,
        system_prompt: str,
        messages: list[dict[str, str]],
    ) -> str:
        self.received_system_prompts.append(system_prompt)
        self.received_messages.append(messages)
        if self.should_fail:
            raise MLInferenceError("Simulated Featherless.ai chat outage.")
        return (
            "An octopus appears near the harbour rocks at [00:00] and again at [00:04], "
            "alongside three Sea Bream. The clip is empty water around [00:02]."
        )
