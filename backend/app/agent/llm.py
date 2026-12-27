"""Talks to the AI models. This is the only file that uses LiteLLM.

LiteLLM gives every AI provider the same interface, so changing the model only
means changing a name in .env. The settings are in app/core/config.py.
"""

import logging
import os
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

# Use the price list that comes with LiteLLM instead of downloading one at startup.
os.environ.setdefault("LITELLM_LOCAL_MODEL_COST_MAP", "True")

import litellm  # noqa: E402
from openai import OpenAIError  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.core.errors import AppError  # noqa: E402
from app.core.tracing import Trace  # noqa: E402

logger = logging.getLogger(__name__)

litellm.suppress_debug_info = True  # no extra text in our logs


async def ask_model(
    instructions: str,
    about_user: str,
    messages: list[dict],
    tools: list[dict],
    trace: Trace,
    may_use_tools: bool = True,
    on_text: Callable[[str], None] = lambda text: None,
    on_undo: Callable[[str], None] = lambda text: None,
) -> Any:
    """Send the conversation to the main model and return its reply.

    instructions must be the same text every time, so the AI provider can cache it.
    Everything that changes, such as the cart and the time, belongs in about_user.
    on_text gets the reply piece by piece, so the user can read along.
    on_undo gets the unfinished text of a model that failed, so the page can remove it.
    If the model fails for any reason, such as no credits left, a limit or an
    outage, the fallback model gets the same conversation.
    """
    settings = get_settings()
    for model in (settings.llm_model, settings.llm_fallback_model):
        connection = get_connection(model)
        if connection is None:
            continue
        # The instructions are left out: they never change, and they are in prompts.py.
        seen = [{"role": "system", "content": about_user}, *messages]
        step = trace.start("generation", "ask the AI", seen, model=model)
        first_text_at = None
        shown = ""  # what the user has read so far
        try:
            stream = await litellm.acompletion(
                **connection,
                messages=[write_system_message(model, instructions, about_user), *messages],
                tools=tools,
                tool_choice="auto" if may_use_tools else "none",
                temperature=settings.llm_temperature,
                max_tokens=settings.llm_max_tokens,
                timeout=settings.llm_timeout_seconds,
                max_retries=0,  # don't wait: go straight to the fallback
                stream=True,
            )
            pieces = []
            async for piece in stream:
                first_text_at = first_text_at or datetime.now(UTC)
                pieces.append(piece)
                if piece.choices and piece.choices[0].delta.content:
                    shown += piece.choices[0].delta.content
                    on_text(piece.choices[0].delta.content)
            reply = litellm.stream_chunk_builder(pieces, messages=messages)
        except OpenAIError as error:  # LiteLLM uses these errors for every provider
            # Only the type: the full message could contain part of the conversation.
            logger.warning("Model %s failed: %s", model, type(error).__name__)
            step.finish(error=type(error).__name__)
            if shown:
                on_undo(shown)
            continue
        if reply is None or not reply.choices:
            logger.warning("Model %s sent an empty reply", model)
            step.finish(error="Empty reply")
            continue
        logger.info("Model %s answered%s", model, describe_cache(reply))
        message = reply.choices[0].message
        step.finish(
            message.model_dump(include={"content", "tool_calls"}),
            completion_start_time=first_text_at,
            **count_tokens(reply),
        )
        return message

    raise AppError(503, "AI_UNAVAILABLE", "Genie can't answer right now. Try again soon.")


def write_system_message(model: str, instructions: str, about_user: str) -> dict[str, Any]:
    """Put the fixed text first, and mark for GPT-6 where it ends.

    The provider then remembers our tools and instructions for about 30 minutes, instead of
    reading them again for every message. What comes after the mark is always read again.
    """
    if "gpt-6" not in model:  # other models have their own way, or cache without a mark
        return {"role": "system", "content": f"{instructions}\n{about_user}"}
    mark = {"mode": "explicit"}
    return {
        "role": "system",
        "content": [
            {"type": "text", "text": instructions, "prompt_cache_breakpoint": mark},
            {"type": "text", "text": about_user},
        ],
    }


def describe_cache(reply: Any) -> str:
    """For the log: how much of our text the provider already knew."""
    usage = getattr(reply, "usage", None)
    details = getattr(usage, "prompt_tokens_details", None)
    cached = getattr(details, "cached_tokens", None) or 0
    return f" ({cached} of {usage.prompt_tokens} input tokens from the cache)" if usage else ""


def count_tokens(reply: Any) -> dict[str, Any]:
    """For Langfuse: the tokens and the price in dollars, as the provider reports them."""
    usage = getattr(reply, "usage", None)
    if usage is None:
        return {}
    details = getattr(usage, "prompt_tokens_details", None)
    cached = getattr(details, "cached_tokens", None) or 0
    tokens = {
        "input": usage.prompt_tokens - cached,
        "input_cached_tokens": cached,
        "output": usage.completion_tokens,
    }
    cost = getattr(usage, "cost", None)
    return {"usage_details": tokens, "cost_details": {"total": cost} if cost else None}


def get_connection(model: str) -> dict[str, Any] | None:
    """Work out how to reach a model. None means that its provider has no key.

    Our model names start with the provider: "openrouter/..." or "llmgateway/...".
    """
    settings = get_settings()
    provider, name = model.split("/", maxsplit=1)

    if provider == "openrouter":
        key = settings.openrouter_api_key.get_secret_value()
        # OpenRouter itself ignores settings that a model doesn't support. If LiteLLM did
        # that (drop_params), it would also remove our mark for the cache.
        connection = {"model": model, "api_key": key, "drop_params": False}
    elif provider == "llmgateway":
        key = settings.llm_gateway_api_key.get_secret_value()
        # LLM Gateway works like OpenAI, but at its own address.
        connection = {
            "model": f"openai/{name}",
            "api_base": settings.llm_gateway_url,
            "api_key": key,
            "drop_params": True,  # leave out settings that a model doesn't support
        }
    else:
        raise ValueError(f"Unknown AI provider in the model name: {model}")

    return connection if key else None
