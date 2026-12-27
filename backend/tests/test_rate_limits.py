"""Rate limits. Each test runs with Redis (if TEST_REDIS_URL is set) and without it."""

import os
import time
from collections.abc import Iterator
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.core import cache, rate_limits
from app.core.config import get_settings
from tests.test_accounts import bearer, error_code, signup
from tests.test_chat import FakeAI, ai, post, say  # noqa: F401
from tests.test_mcp import call, refused
from tests.test_restaurants import login

DEAD_REDIS = "redis://default:my-secret@127.0.0.1:1"  # nothing listens there
WRONG_LOGIN = {"email": "nobody@example.com", "password": "wrong-password"}


@pytest.fixture(params=["redis", "no redis", "redis is down"], autouse=True)
def storage(request: pytest.FixtureRequest, monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    url = {"redis": os.environ.get("TEST_REDIS_URL", ""), "no redis": ""}
    if request.param == "redis" and not url["redis"]:
        pytest.skip("Set TEST_REDIS_URL to run Redis tests (see README).")
    address = SecretStr(url.get(request.param, DEAD_REDIS))
    monkeypatch.setattr(get_settings(), "redis_url", address)
    cache.get_redis.cache_clear()
    yield
    cache.get_redis.cache_clear()


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch) -> dict[str, float]:
    """A clock that we move by hand. It starts at a new day that no other test uses."""
    day = 30_000 + time.monotonic_ns() % 1_000_000_000
    now = {"time": float(day * rate_limits.DAY)}
    monkeypatch.setattr(rate_limits, "time", SimpleNamespace(time=lambda: now["time"]))
    return now


def set_limit(monkeypatch: pytest.MonkeyPatch, name: str, value: int) -> None:
    monkeypatch.setattr(get_settings(), name, value)


def try_login(api: TestClient) -> Any:
    return api.post("/api/auth/login", json=WRONG_LOGIN)


def test_password_guessing_is_stopped(
    api: TestClient, monkeypatch: pytest.MonkeyPatch, clock: dict[str, float]
) -> None:
    set_limit(monkeypatch, "login_per_minute", 3)
    clock["time"] += 15
    assert [try_login(api).status_code for _ in range(5)] == [401, 401, 401, 429, 429]

    reply = try_login(api)
    assert error_code(reply) == "RATE_LIMITED"
    assert reply.headers["Retry-After"] == "45"
    assert "Try again in 45 seconds" in reply.json()["error"]["message"]
    # Signup shares the limit.
    assert api.post("/api/auth/signup", json={}).status_code == 429

    clock["time"] += 45  # a new minute
    assert try_login(api).status_code == 401


def test_a_fake_address_does_not_help(
    api: TestClient, monkeypatch: pytest.MonkeyPatch, clock: dict[str, float]
) -> None:
    set_limit(monkeypatch, "login_per_minute", 2)

    def try_from(real: str, fake: str) -> int:
        headers = {"CF-Connecting-IP": real, "X-Forwarded-For": fake}
        return api.post("/api/auth/login", json=WRONG_LOGIN, headers=headers).status_code

    monkeypatch.setattr(get_settings(), "render", True)
    assert [try_from("1.1.1.1", f"9.9.9.{i}") for i in range(3)] == [401, 401, 429]
    assert try_from("2.2.2.2", "9.9.9.9") == 401  # another visitor isn't affected

    # Without Cloudflare in front, anyone could write that header, so we ignore it.
    monkeypatch.setattr(get_settings(), "render", False)
    assert [try_from(f"3.3.3.{i}", "") for i in range(3)] == [401, 401, 429]


def test_test_tokens_are_limited(
    api: TestClient, monkeypatch: pytest.MonkeyPatch, clock: dict[str, float]
) -> None:
    set_limit(monkeypatch, "eval_tokens_per_minute", 2)
    body = {"city": "Pune", "diet": "veg", "allergens": []}
    codes = [api.post("/api/eval/token", json=body).status_code for _ in range(3)]
    assert codes == [200, 200, 429]


def test_chat_is_limited_per_user(
    api: TestClient,
    ai: FakeAI,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
    clock: dict[str, float],
) -> None:
    set_limit(monkeypatch, "chat_per_minute", 2)
    set_limit(monkeypatch, "chat_per_day", 3)
    first, second = login(api), login(api)
    ai.script = [say("Hello.")] * 4
    assert [post(api, first, "hi").status_code for _ in range(3)] == [200, 200, 429]
    assert post(api, second, "hi").status_code == 200  # another user isn't affected

    clock["time"] += 60  # a new minute, but the same day
    assert post(api, first, "hi").status_code == 200
    reply = post(api, first, "hi")
    assert reply.status_code == 429
    assert "Try again in 24 hours" in reply.json()["error"]["message"]
    assert ai.script == []  # the refused messages never reached the AI
    # Only the chat is limited: the user can still order.
    item = api.post("/api/cart/items", json={"dish_id": "D2114"}, headers=first)
    assert item.status_code == 200


def test_new_test_users_do_not_give_more_chat(
    api: TestClient,
    ai: FakeAI,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
    clock: dict[str, float],
) -> None:
    monkeypatch.setattr(get_settings(), "render", True)
    set_limit(monkeypatch, "chat_per_day_per_ip", 2)
    set_limit(monkeypatch, "chat_per_day_test_users", 3)

    def chat_from(ip: str, user: dict[str, str]) -> int:
        return post(api, user | {"CF-Connecting-IP": ip}, "hi").status_code

    ai.script = [say("Hello.")] * 4
    # One visitor who takes a new test user for every message.
    assert [chat_from("1.1.1.1", login(api)) for _ in range(4)] == [200, 200, 429, 429]
    # Other addresses share what is left for test users. Refused messages didn't use it up.
    assert chat_from("2.2.2.2", login(api)) == 200
    assert chat_from("3.3.3.3", login(api)) == 429
    # An account with a login, such as the judges' demo account, can still chat.
    account = bearer(signup(api).json()["token"])
    assert chat_from("4.4.4.4", account) == 200


def test_mcp_is_limited_per_user(
    api: TestClient, monkeypatch: pytest.MonkeyPatch, clock: dict[str, float]
) -> None:
    set_limit(monkeypatch, "mcp_per_minute", 2)
    first, second = login(api), login(api)
    call(api, first, "view_cart")
    call(api, first, "view_cart")
    assert "RATE_LIMITED: Too many requests" in refused(api, first, "view_cart")
    call(api, second, "view_cart")


def test_the_planned_limits() -> None:
    planned = type(get_settings()).model_fields
    assert planned["chat_per_minute"].default == 10
    assert planned["chat_per_day"].default == 100
    assert planned["chat_per_day_per_ip"].default == 300
    assert planned["chat_per_day_test_users"].default == 500
    assert planned["login_per_minute"].default == 10
    assert planned["mcp_per_minute"].default == 120
    assert planned["eval_tokens_per_minute"].default == 60


def test_the_redis_password_is_not_logged(
    api: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    try_login(api)
    assert "my-secret" not in caplog.text


def test_guests_are_limited_but_users_are_not(
    api: TestClient, monkeypatch: pytest.MonkeyPatch, clock: dict[str, float]
) -> None:
    set_limit(monkeypatch, "guest_per_minute", 2)
    path = "/api/restaurants/choices"
    assert [api.get(path).status_code for _ in range(3)] == [200, 200, 429]
    assert api.get(path, headers=login(api)).status_code == 200
