"""Talks to the AI models. This is the only file that uses LiteLLM.

LiteLLM gives every AI provider the same interface, so changing the model only
means changing a name in .env. The settings are in app/core/config.py.
"""

import logging
import os
from typing import Any

# Use the price list that comes with LiteLLM instead of downloading one at startup.
os.environ.setdefault("LITELLM_LOCAL_MODEL_COST_MAP", "True")

import litellm  # noqa: E402
from openai import OpenAIError  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.core.errors import AppError  # noqa: E402

logger = logging.getLogger(__name__)

litellm.suppress_debug_info = True  # no extra text in our logs


async def ask_model(messages: list[dict], tools: list[dict] | None = None) -> Any:
    """Send the conversation to the main model and return its reply.

    If that fails for any reason, such as no credits left, a limit or an outage,
    the fallback model gets the same conversation.
    """
    settings = get_settings()
    for model in (settings.llm_model, settings.llm_fallback_model):
        connection = get_connection(model)
        if connection is None:
            continue
        try:
            response = await litellm.acompletion(
                **connection,
                messages=messages,
                tools=tools,
                temperature=settings.llm_temperature,
                max_tokens=settings.llm_max_tokens,
                timeout=settings.llm_timeout_seconds,
                max_retries=0,  # don't wait: go straight to the fallback
                drop_params=True,  # leave out settings that a model doesn't support
            )
        except OpenAIError as error:  # LiteLLM uses these errors for every provider
            # Only the type: the full message could contain part of the conversation.
            logger.warning("Model %s failed: %s", model, type(error).__name__)
            continue
        logger.info("Model %s answered", model)
        return response.choices[0].message

    raise AppError(503, "AI_UNAVAILABLE", "Genie can't answer right now. Try again soon.")


def get_connection(model: str) -> dict[str, str] | None:
    """Work out how to reach a model. None means that its provider has no key.

    Our model names start with the provider: "openrouter/..." or "llmgateway/...".
    """
    settings = get_settings()
    provider, name = model.split("/", maxsplit=1)

    if provider == "openrouter":
        key = settings.openrouter_api_key.get_secret_value()
        connection = {"model": model, "api_key": key}
    elif provider == "llmgateway":
        key = settings.llm_gateway_api_key.get_secret_value()
        # LLM Gateway works like OpenAI, but at its own address.
        connection = {
            "model": f"openai/{name}",
            "api_base": settings.llm_gateway_url,
            "api_key": key,
        }
    else:
        raise ValueError(f"Unknown AI provider in the model name: {model}")

    return connection if key else None
