from __future__ import annotations

import re
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from app.domain.entities import (
    AnnotationRecord,
    ChatMessageRecord,
    FrameAnalysisRecord,
    VideoRecord,
)
from app.domain.enums import AnnotationStatus, ChatRole
from app.domain.interfaces import (
    AnnotationRepository,
    ChatMessageRepository,
    FrameAnalysisRepository,
    VideoChatClient,
    VideoRepository,
)
from app.exceptions import DomainError, NotFoundError

MMSS_PATTERN = re.compile(r"(?<!\d)(\d{1,2}):(\d{2}(?:\.\d{1,2})?)(?!\d)")
SECONDS_PATTERN = re.compile(r"(?<!\d)(\d{1,4}(?:\.\d{1,2})?)\s*s\b", re.IGNORECASE)
MAX_HISTORY_MESSAGES = 10


def format_mmss(seconds: float) -> str:
    safe = max(0.0, seconds)
    mins = int(safe // 60)
    secs = safe - mins * 60
    if abs(secs - round(secs)) < 0.05:
        return f"{mins:02d}:{int(round(secs)):02d}"
    return f"{mins:02d}:{secs:04.1f}"


def extract_cited_timestamps(
    text: str,
    duration_seconds: float | None = None,
) -> list[float]:
    """Extract unique, ordered timestamps cited in [MM:SS], MM:SS, or 12.5s form."""
    matches: list[tuple[int, float]] = []
    for match in MMSS_PATTERN.finditer(text):
        mins = int(match.group(1))
        secs = float(match.group(2))
        if secs >= 60.0:
            continue
        matches.append((match.start(), round(mins * 60.0 + secs, 2)))

    for match in SECONDS_PATTERN.finditer(text):
        val = round(float(match.group(1)), 2)
        matches.append((match.start(), val))

    matches.sort(key=lambda item: item[0])

    upper_bound = (duration_seconds + 0.5) if duration_seconds and duration_seconds > 0 else None
    seen: list[float] = []
    for _, ts in matches:
        if ts < 0:
            continue
        if upper_bound is not None and ts > upper_bound:
            continue
        if any(abs(ts - existing) < 0.05 for existing in seen):
            continue
        seen.append(ts)
    return seen


def build_video_context_prompt(
    *,
    video: VideoRecord,
    frame_analyses: list[FrameAnalysisRecord],
    annotations: list[AnnotationRecord],
) -> str:
    duration_text = format_mmss(video.duration_seconds) if video.duration_seconds else "unknown"
    lines = [
        "You are AnemoHub's marine-biology video analysis assistant.",
        "Answer the biologist's question concisely and accurately using ONLY the observed",
        "video evidence below. Always cite specific moments in bracketed [MM:SS] format",
        "(for example, [00:04] or [00:08]) so the user can click to jump straight there.",
        "Do not invent species or timestamps not present in the evidence. If the clip has",
        "not been scanned yet, tell the user to run 'Scan Video' first.",
        "",
        f"Clip: {video.filename} (duration: {duration_text})",
    ]

    if frame_analyses:
        lines.append("")
        lines.append("Sampled Keyframes:")
        for frame in frame_analyses:
            tag = "MARINE LIFE" if frame.has_marine_life else "EMPTY WATER"
            lines.append(f"- [{format_mmss(frame.timestamp_seconds)}] ({tag}): {frame.summary}")
    else:
        lines.append("")
        lines.append("Sampled Keyframes: None yet (AI scan has not been run on this clip).")

    relevant_annotations = [
        ann for ann in annotations if ann.status != AnnotationStatus.FALSE_POSITIVE
    ]
    if relevant_annotations:
        lines.append("")
        lines.append("Saved Species Sightings & Biologist Markers:")
        for ann in relevant_annotations:
            if ann.end_timestamp_seconds and ann.end_timestamp_seconds > ann.timestamp_seconds:
                ts_label = (
                    f"[{format_mmss(ann.timestamp_seconds)}]"
                    f"–[{format_mmss(ann.end_timestamp_seconds)}]"
                )
            else:
                ts_label = f"[{format_mmss(ann.timestamp_seconds)}]"
            note_part = f" — {ann.notes}" if ann.notes.strip() else ""
            lines.append(
                f"- {ts_label} {ann.species_label} x{ann.count} "
                f"({ann.status.value}, {ann.source.value}){note_part}"
            )

    return "\n".join(lines)


class ChatService:
    def __init__(
        self,
        *,
        video_repository: VideoRepository,
        frame_analysis_repository: FrameAnalysisRepository,
        annotation_repository: AnnotationRepository,
        chat_message_repository: ChatMessageRepository,
        chat_client: VideoChatClient,
    ) -> None:
        self._video_repository = video_repository
        self._frame_analysis_repository = frame_analysis_repository
        self._annotation_repository = annotation_repository
        self._chat_message_repository = chat_message_repository
        self._chat_client = chat_client

    async def ask_video(
        self,
        *,
        video_id: UUID,
        question: str,
    ) -> tuple[ChatMessageRecord, ChatMessageRecord]:
        cleaned_question = question.strip()
        if not cleaned_question:
            raise DomainError("Question cannot be empty.", code="empty_question")

        video = self._video_repository.get_by_id(video_id)
        if video is None:
            raise NotFoundError(
                f"Video '{video_id}' was not found.",
                code="video_not_found",
            )

        frame_analyses = self._frame_analysis_repository.list_by_video_id(video_id)
        annotations = self._annotation_repository.list_by_video_id(video_id)
        history = self._chat_message_repository.list_by_video_id(video_id)

        system_prompt = build_video_context_prompt(
            video=video,
            frame_analyses=frame_analyses,
            annotations=annotations,
        )
        recent_messages = [
            {"role": item.role.value, "content": item.content}
            for item in history[-MAX_HISTORY_MESSAGES:]
        ]
        recent_messages.append({"role": ChatRole.USER.value, "content": cleaned_question})

        answer_text = await self._chat_client.answer_question(
            system_prompt=system_prompt,
            messages=recent_messages,
        )
        cited = extract_cited_timestamps(answer_text, duration_seconds=video.duration_seconds)

        now = datetime.now(UTC)
        user_record = self._chat_message_repository.create(
            ChatMessageRecord(
                id=uuid4(),
                video_id=video_id,
                role=ChatRole.USER,
                content=cleaned_question,
                cited_timestamps=[],
                created_at=now,
            )
        )
        assistant_record = self._chat_message_repository.create(
            ChatMessageRecord(
                id=uuid4(),
                video_id=video_id,
                role=ChatRole.ASSISTANT,
                content=answer_text,
                cited_timestamps=cited,
                created_at=now + timedelta(milliseconds=1),
            )
        )
        return user_record, assistant_record
