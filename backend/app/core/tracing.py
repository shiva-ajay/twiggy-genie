"""Records what Genie does in Langfuse, so that we can look inside each answer.

One chat message is one trace. Inside it, every AI call and every tool call is a step,
with its input, output, time and cost. Without keys in .env, nothing is recorded.
The library sends everything in the background, so the chat never waits for Langfuse.
"""

import re
import uuid
from functools import lru_cache
from typing import Any

from langfuse import Langfuse, propagate_attributes
from langfuse.span_filter import is_langfuse_span

from app.core.config import get_settings

HIDDEN = "[hidden]"
EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
PHONE = re.compile(r"(?<!\d)(\+?91[ -]?)?[6-9]\d{4}[ -]?\d{5}(?!\d)")
PRIVATE_FIELDS = ("address", "confirmation_id")


@lru_cache
def get_langfuse() -> Langfuse | None:
    """Return the connection, or None if the keys are not set."""
    settings = get_settings()
    secret_key = settings.langfuse_secret_key.get_secret_value()
    if not settings.langfuse_public_key or not secret_key:
        return None
    return Langfuse(
        public_key=settings.langfuse_public_key,
        secret_key=secret_key,
        base_url=settings.langfuse_base_url,
        timeout=15,  # seconds. The 5 it normally waits were too few on slow internet
        should_export_span=is_langfuse_span,  # only what this file records
    )


def close_tracing() -> None:
    """Send what is still waiting, before the server stops."""
    langfuse = get_langfuse()
    if langfuse is not None:
        langfuse.shutdown()


class Step:
    """One AI call, one tool call, or the whole message."""

    def __init__(self, observation: Any, private: list[str]) -> None:
        self.observation = observation  # None when we don't record
        self.private = private

    def finish(self, output: Any = None, error: str = "", **details: Any) -> None:
        if self.observation is None:
            return
        if error:
            details |= {"level": "ERROR", "status_message": hide_private(error, self.private)}
        self.observation.update(output=hide_private(output, self.private), **details)
        self.observation.end()


class Trace:
    """Everything that happens for one chat message."""

    def __init__(
        self, user_id: uuid.UUID, conversation_id: uuid.UUID, text: str, private: list[str]
    ) -> None:
        """private is what must never be sent, such as the user's name and address."""
        self.private = private
        # Langfuse groups by these: all messages of one user, and of one conversation.
        self.labels = {
            "user_id": str(user_id),
            "session_id": str(conversation_id),
            "trace_name": "chat message",
        }
        self.whole = Step(None, private)
        langfuse = get_langfuse()
        if langfuse is not None:
            with propagate_attributes(**self.labels):
                message = langfuse.start_observation(
                    name="chat message", as_type="agent", input=hide_private(text, private)
                )
            self.whole = Step(message, private)

    def start(self, kind: str, name: str, inputs: Any, **details: Any) -> Step:
        """Begin a step. kind is "generation" for an AI call, or "tool"."""
        if self.whole.observation is None:
            return Step(None, self.private)
        with propagate_attributes(**self.labels):
            observation = self.whole.observation.start_observation(
                name=name, as_type=kind, input=hide_private(inputs, self.private), **details
            )
        return Step(observation, self.private)


def hide_private(data: Any, private: list[str]) -> Any:
    """Return a copy without personal details, however deep they are inside the data."""
    if isinstance(data, dict):
        return {
            key: HIDDEN if key in PRIVATE_FIELDS and value else hide_private(value, private)
            for key, value in data.items()
        }
    if isinstance(data, list):
        return [hide_private(item, private) for item in data]
    if not isinstance(data, str):
        return data
    for value in private:
        # Only whole words: a user called "Om" must not change "Tomato".
        data = re.sub(rf"(?<!\w){re.escape(value)}(?!\w)", HIDDEN, data, flags=re.IGNORECASE)
    return PHONE.sub(HIDDEN, EMAIL.sub(HIDDEN, data))
