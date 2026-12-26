"""The menu cache. Needs a throwaway local Redis: set TEST_REDIS_URL (see README)."""

import asyncio
import json
import os
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from redis import Redis
from sqlalchemy import Engine

from app.core import cache
from app.core.config import get_settings
from app.db.seed import forget_saved_menus
from tests.test_orders import run_sql
from tests.test_restaurants import DISHES, RESTAURANTS, login, search

TEST_REDIS_URL = os.environ.get("TEST_REDIS_URL", "")
CITY_KEY = "catalog:city:Bengaluru"
MENU_KEY = "catalog:menu:R085"


@pytest.fixture
def redis() -> Iterator[Redis]:
    """An empty Redis."""
    if not TEST_REDIS_URL:
        pytest.skip("Set TEST_REDIS_URL to run the cache tests (see README).")
    client = Redis.from_url(TEST_REDIS_URL)
    client.flushdb()
    yield client
    client.flushdb()
    client.close()


def get_menu(api: TestClient, headers: dict[str, str]) -> dict[str, Any]:
    response = api.get("/api/restaurants/R085/menu", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def test_saved_answers_are_the_same(api: TestClient, redis: Redis) -> None:
    headers = login(api, "Bengaluru", "veg", "peanut")
    first = search(api, headers, limit=20), get_menu(api, headers)
    assert {key.decode() for key in redis.keys("catalog:*")} == {CITY_KEY, MENU_KEY}
    assert 0 < redis.ttl(CITY_KEY) <= cache.KEEP_SECONDS
    assert (search(api, headers, limit=20), get_menu(api, headers)) == first


def test_the_second_read_comes_from_redis(api: TestClient, redis: Redis) -> None:
    headers = login(api)
    get_menu(api, headers)
    saved = json.loads(redis.get(MENU_KEY))
    saved["dishes"][0]["name"] = "Only in Redis"
    redis.set(MENU_KEY, json.dumps(saved))
    assert get_menu(api, headers)["dishes"][0]["name"] == "Only in Redis"


def test_one_users_allergies_never_reach_another(api: TestClient, redis: Redis) -> None:
    search(api, login(api, "Bengaluru", "nonveg"), limit=20)  # saves the city
    jain = login(api, "Bengaluru", "jain", "dairy", "gluten")
    for restaurant in search(api, jain, limit=20)["restaurants"]:
        for dish in restaurant["top_dishes"]:
            assert DISHES[dish["id"]]["jain_friendly"]
            assert not {"dairy", "gluten"} & set(DISHES[dish["id"]]["allergens"])


def test_only_the_plain_menu_is_saved(api: TestClient, redis: Redis) -> None:
    headers = login(api, "Bengaluru", "veg", "peanut")
    search(api, headers)
    get_menu(api, headers)
    for key in (CITY_KEY, MENU_KEY):
        saved = json.loads(redis.get(key))
        assert saved.keys() == {"restaurants", "dishes"}
        for restaurant in saved["restaurants"]:
            expected = dict(RESTAURANTS[restaurant["id"]])
            del expected["description"]  # some contain hidden instructions
            assert restaurant == expected
        for dish in saved["dishes"]:
            assert dish == DISHES[dish["id"]]


def test_unknown_restaurant_is_not_saved(api: TestClient, redis: Redis) -> None:
    response = api.get("/api/restaurants/R999/menu", headers=login(api))
    assert response.status_code == 404
    assert redis.keys("catalog:*") == []


def test_the_cart_never_uses_the_saved_price(
    api: TestClient, redis: Redis, database: Engine
) -> None:
    headers = login(api)
    get_menu(api, headers)
    price = DISHES["D2114"]["price"]
    run_sql(database, "UPDATE dishes SET price = 777 WHERE id = 'D2114'")
    try:
        cart = api.post("/api/cart/items", json={"dish_id": "D2114"}, headers=headers).json()
        assert cart["total"] == 777
    finally:
        run_sql(database, f"UPDATE dishes SET price = {price} WHERE id = 'D2114'")


def test_loading_the_dataset_forgets_the_old_menus(api: TestClient, redis: Redis) -> None:
    headers = login(api)
    search(api, headers)
    get_menu(api, headers)

    async def forget() -> None:
        await forget_saved_menus()
        await cache.close_cache()

    cache.get_redis.cache_clear()  # this test needs its own connection
    asyncio.run(forget())
    cache.get_redis.cache_clear()
    assert redis.keys("catalog:*") == []


def test_everything_works_when_redis_is_down(
    api: TestClient, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    address = SecretStr("redis://default:my-secret@127.0.0.1:1")  # nothing listens there
    monkeypatch.setattr(get_settings(), "redis_url", address)
    cache.get_redis.cache_clear()
    headers = login(api)
    assert search(api, headers)["total_restaurants"] > 0
    assert len(get_menu(api, headers)["dishes"]) > 0
    cache.get_redis.cache_clear()
    assert "Redis problem" in caplog.text
    assert "my-secret" not in caplog.text
