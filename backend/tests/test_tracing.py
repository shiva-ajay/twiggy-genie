"""What we send to Langfuse. The real library runs, but keeps everything in memory."""

import json
import uuid
from collections.abc import Iterator
from types import SimpleNamespace as Fake
from typing import Any

import pytest
from fastapi.testclient import TestClient
from langfuse import Langfuse
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

from app.agent.llm import count_tokens
from app.core import tracing
from app.core.tracing import hide_private
from tests.test_chat import FakeAI, ai, preview_dish, say, talk, use  # noqa: F401
from tests.test_orders import set_profile
from tests.test_restaurants import login


class Recorder:
    def __init__(self) -> None:
        self.memory = InMemorySpanExporter()
        self.langfuse = Langfuse(
            public_key=f"test-{uuid.uuid4()}",  # the library keeps one client per key
            secret_key="test",
            tracer_provider=TracerProvider(),
            span_exporter=self.memory,
        )

    def read(self) -> list[dict[str, Any]]:
        """Every finished step, oldest first."""
        self.langfuse.flush()
        spans = sorted(self.memory.get_finished_spans(), key=lambda span: span.start_time)
        return [{"name": span.name, "span": span, **span.attributes} for span in spans]


@pytest.fixture
def recorder(monkeypatch: pytest.MonkeyPatch) -> Iterator[Recorder]:
    recorder = Recorder()
    monkeypatch.setattr(tracing, "get_langfuse", lambda: recorder.langfuse)
    yield recorder
    recorder.langfuse.shutdown()


def test_one_message_is_one_trace(
    api: TestClient,
    ai: FakeAI,  # noqa: F811
    recorder: Recorder,
) -> None:
    headers = login(api)
    ai.script = [use("search_restaurants", query="dosa"), say("I found a dosa.")]
    _, chat = talk(api, headers, "Find a dosa")
    whole, search = recorder.read()  # FakeAI replaces the AI calls, so they aren't here

    assert [whole["name"], search["name"]] == ["chat message", "search_restaurants"]
    assert search["span"].parent.span_id == whole["span"].context.span_id
    assert whole["langfuse.observation.input"] == "Find a dosa"
    assert whole["langfuse.observation.output"] == "I found a dosa."
    assert json.loads(search["langfuse.observation.input"]) == {"query": "dosa"}
    for step in (whole, search):
        assert step["session.id"] == chat


def test_personal_details_are_never_sent(
    api: TestClient,
    ai: FakeAI,  # noqa: F811
    recorder: Recorder,
) -> None:
    headers = login(api)
    secrets = ["Ravi Kumar", "9876543210", "12 Lake Road", "ravi@example.com"]
    set_profile(api, headers, name=secrets[0], phone=secrets[1], address=secrets[2])
    _, chat = preview_dish(api, ai, headers)
    talk(api, headers, "yes", chat)  # placed: the preview and the order hold the address
    ai.script = [say("Hello Ravi Kumar!")]
    talk(api, headers, "I'm ravi kumar, 98765 43210, ravi@example.com, 12 lake road", chat)

    steps = recorder.read()
    assert "place_order" in [step["name"] for step in steps]
    sent = " ".join(str(step) + str(dict(step["span"].attributes)) for step in steps).lower()
    token = headers["Authorization"].removeprefix("Bearer ")
    for secret in [*secrets, "98765 43210", token]:
        assert secret.lower() not in sent
    assert "Hello [hidden]!" in [step.get("langfuse.observation.output") for step in steps]


def test_a_refused_tool_is_marked_as_an_error(
    api: TestClient,
    ai: FakeAI,  # noqa: F811
    recorder: Recorder,
) -> None:
    ai.script = [use("add_to_cart", dish_id="D9999"), say("That dish doesn't exist.")]
    talk(api, login(api), "Add D9999")
    step = recorder.read()[1]
    assert step["langfuse.observation.level"] == "ERROR"
    assert step["langfuse.observation.status_message"].startswith("DISH_NOT_FOUND")


def test_chat_works_when_langfuse_is_down(
    api: TestClient,
    ai: FakeAI,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    nobody = Langfuse(
        public_key=f"test-{uuid.uuid4()}",
        secret_key="test",
        base_url="http://127.0.0.1:1",
        tracer_provider=TracerProvider(),
        timeout=1,
    )
    monkeypatch.setattr(tracing, "get_langfuse", lambda: nobody)
    ai.script = [say("Hello.")]
    events, _ = talk(api, login(api), "hi")
    assert events["done"]["reply"] == "Hello."
    nobody.shutdown()


def test_hiding_keeps_normal_text() -> None:
    text = "Tomato dosa ₹272, order 3f2a9876-5432-4aaa-8bbb-123456789012, om"
    assert hide_private({"text": [text]}, ["Om"]) == {
        "text": ["Tomato dosa ₹272, order 3f2a9876-5432-4aaa-8bbb-123456789012, [hidden]"]
    }
    assert hide_private({"address": None, "total": 272}, []) == {"address": None, "total": 272}


def test_cached_tokens_are_not_counted_twice() -> None:
    usage = Fake(
        prompt_tokens=100,
        completion_tokens=7,
        prompt_tokens_details=Fake(cached_tokens=80),
        cost=0.5,
    )
    assert count_tokens(Fake(usage=usage)) == {
        "usage_details": {"input": 20, "input_cached_tokens": 80, "output": 7},
        "cost_details": {"total": 0.5},
    }
