from __future__ import annotations

from pydantic import BaseModel, Field

from app.schemas.video import ChatMessageResponse


class ChatAskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=1000)


class ChatAskResponse(BaseModel):
    user_message: ChatMessageResponse
    assistant_message: ChatMessageResponse
