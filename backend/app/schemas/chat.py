"""What the chat endpoints accept and return."""

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class ChatInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    # The pattern refuses the zero character, which Postgres can't store.
    message: str = Field(min_length=1, max_length=2000, pattern=r"^[^\x00]*$")
    conversation_id: uuid.UUID | None = Field(
        default=None, description="Leave it out to start a new conversation"
    )


class ConversationSummary(BaseModel):
    id: uuid.UUID
    title: str | None
    created_at: datetime


class MessageOutput(BaseModel):
    role: Literal["user", "assistant"]
    content: str
    tool_trace: list[dict[str, Any]] | None  # the tools Genie used for this reply
    created_at: datetime


class ConversationOutput(ConversationSummary):
    messages: list[MessageOutput]
