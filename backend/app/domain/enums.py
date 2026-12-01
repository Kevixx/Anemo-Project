from __future__ import annotations

from enum import StrEnum


class VideoStatus(StrEnum):
    UPLOADED = "uploaded"
    PROCESSING = "processing"
    READY = "ready"
    FAILED = "failed"


class AnnotationStatus(StrEnum):
    PREDICTED = "predicted"
    VERIFIED = "verified"
    FALSE_POSITIVE = "false_positive"


class AnnotationSource(StrEnum):
    AUTO_SCAN = "auto_scan"
    FRAME_INSPECT = "frame_inspect"
    BIOLOGIST = "biologist"


class ChatRole(StrEnum):
    USER = "user"
    ASSISTANT = "assistant"
