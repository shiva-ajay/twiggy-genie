"""The AI models and the fallback, tested with fake OpenRouter and LLM Gateway servers."""

import asyncio
import json
import threading
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import pytest
from pydantic import SecretStr

from app.agent.llm import ask_model
from app.core.config import get_settings
from app.core.errors import AppError

QUESTION = [{"role": "user", "content": "my-private-question"}]
TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "view_cart",
            "description": "Show the cart",
            "parameters": {"type": "object", "properties": {}},
        },
    }
]


class FakeProvider:
    """A small web server that answers like OpenAI, or fails with an error."""

    def __init__(self) -> None:
        self.status = 200
        self.error_code = ""
        self.requests: list[dict[str, Any]] = []
        self.keys: list[str | None] = []
        provider = self

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self) -> None:
                body = self.rfile.read(int(self.headers["Content-Length"]))
                provider.requests.append(json.loads(body))
                provider.keys.append(self.headers["Authorization"])
                reply = json.dumps(provider.reply()).encode()
                self.send_response(provider.status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(reply)))
                self.end_headers()
                self.wfile.write(reply)

            def log_message(self, *args: Any) -> None:
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.server.server_port}/v1"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def reply(self) -> dict[str, Any]:
        if self.status != 200:
            return {"error": {"message": "failed", "code": self.error_code}}
        call = {
            "id": "call_1",
            "type": "function",
            "function": {"name": "view_cart", "arguments": "{}"},
        }
        message = {"role": "assistant", "content": None, "tool_calls": [call]}
        choice = {"index": 0, "message": message, "finish_reason": "tool_calls"}
        return {
            "id": "1",
            "object": "chat.completion",
            "created": 1,
            "model": "fake",
            "choices": [choice],
            "usage": {"prompt_tokens": 1, "completion_tokens": 1, "total_tokens": 2},
        }


@pytest.fixture
def providers(monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[FakeProvider, FakeProvider]]:
    openrouter, gateway = FakeProvider(), FakeProvider()
    monkeypatch.setenv("OPENROUTER_API_BASE", openrouter.url)
    settings = get_settings()
    monkeypatch.setattr(settings, "llm_gateway_url", gateway.url)
    monkeypatch.setattr(settings, "openrouter_api_key", SecretStr("openrouter-secret"))
    monkeypatch.setattr(settings, "llm_gateway_api_key", SecretStr("gateway-secret"))
    monkeypatch.setattr(settings, "llm_model", "openrouter/openai/gpt-6-luna")
    monkeypatch.setattr(settings, "llm_fallback_model", "llmgateway/claude-haiku-5-5")
    yield openrouter, gateway
    openrouter.server.shutdown()
    gateway.server.shutdown()


def ask() -> Any:
    return asyncio.run(ask_model(QUESTION, TOOLS))


def test_openrouter_is_used_first(providers: tuple[FakeProvider, FakeProvider]) -> None:
    openrouter, gateway = providers
    assert ask().tool_calls[0].function.name == "view_cart"
    assert openrouter.keys == ["Bearer openrouter-secret"]
    assert openrouter.requests[0]["model"] == "openai/gpt-6-luna"
    assert openrouter.requests[0]["tools"] == TOOLS
    assert gateway.requests == []


@pytest.mark.parametrize(
    ("status", "error_code"),
    [
        (402, "insufficient_credits"),  # no credits left
        (429, "rate_limit_exceeded"),
        (401, "invalid_api_key"),
        (404, "model_not_found"),
        (500, "server_error"),
        (503, "overloaded"),
    ],
)
def test_llm_gateway_takes_over_when_openrouter_fails(
    providers: tuple[FakeProvider, FakeProvider], status: int, error_code: str
) -> None:
    openrouter, gateway = providers
    openrouter.status, openrouter.error_code = status, error_code
    assert ask().tool_calls[0].function.name == "view_cart"
    assert len(openrouter.requests) == 1  # no waiting and retrying
    assert gateway.keys == ["Bearer gateway-secret"]  # never the other key
    assert gateway.requests[0]["model"] == "claude-haiku-5-5"
    assert gateway.requests[0]["messages"] == QUESTION
    assert gateway.requests[0]["tools"] == TOOLS


def test_a_provider_without_a_key_is_skipped(
    providers: tuple[FakeProvider, FakeProvider], monkeypatch: pytest.MonkeyPatch
) -> None:
    openrouter, gateway = providers
    monkeypatch.setattr(get_settings(), "openrouter_api_key", SecretStr(""))
    ask()
    assert (len(openrouter.requests), len(gateway.requests)) == (0, 1)

    monkeypatch.setattr(get_settings(), "llm_gateway_api_key", SecretStr(""))
    with pytest.raises(AppError):
        ask()


def test_unknown_provider_is_a_clear_mistake(
    providers: tuple[FakeProvider, FakeProvider], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "llm_model", "openai/gpt-6-luna")
    with pytest.raises(ValueError, match="Unknown AI provider"):
        ask()


def test_clear_error_when_both_fail(
    providers: tuple[FakeProvider, FakeProvider], caplog: pytest.LogCaptureFixture
) -> None:
    for provider in providers:
        provider.status, provider.error_code = 402, "insufficient_credits"
    with pytest.raises(AppError) as error:
        ask()
    assert (error.value.status_code, error.value.code) == (503, "AI_UNAVAILABLE")
    assert "Model openrouter/openai/gpt-6-luna failed" in caplog.text
    assert "Model llmgateway/claude-haiku-5-5 failed" in caplog.text
    assert "secret" not in caplog.text
    assert "my-private-question" not in caplog.text


def test_settings_reach_both_models(
    providers: tuple[FakeProvider, FakeProvider], monkeypatch: pytest.MonkeyPatch
) -> None:
    openrouter, gateway = providers
    monkeypatch.setattr(get_settings(), "llm_temperature", 0.7)
    monkeypatch.setattr(get_settings(), "llm_max_tokens", 123)
    openrouter.status = 500
    ask()
    for request in (openrouter.requests[0], gateway.requests[0]):
        assert request["temperature"] == 0.7
        assert 123 in (request.get("max_tokens"), request.get("max_completion_tokens"))
