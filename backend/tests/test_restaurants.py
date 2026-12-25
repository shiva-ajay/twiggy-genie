"""Search and menus, checked against the JSON files rather than our own code."""

import asyncio
from datetime import time
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine

from app.db.seed import load_rows, seed
from app.services.catalog_service import is_within_hours
from tests.test_accounts import bearer, error_code

RESTAURANTS = {row["id"]: row for row in load_rows("restaurants.json")}
DISHES = {row["id"]: row for row in load_rows("dishes.json")}


@pytest.fixture(scope="session")
def catalogue(database: Engine) -> None:
    from app.db.session import get_engine, get_session_factory

    async def load() -> None:
        await seed()
        await get_engine().dispose()  # the app opens its own connections

    asyncio.run(load())
    get_engine.cache_clear()
    get_session_factory.cache_clear()


@pytest.fixture
def api(catalogue: None, client: TestClient) -> TestClient:
    return client


def login(api: TestClient, city: str = "Bengaluru", diet: str = "nonveg", *allergens: str):
    body = {"city": city, "diet": diet, "allergens": allergens}
    return bearer(api.post("/api/eval/token", json=body).json()["token"])


def search(api: TestClient, headers: dict[str, str], **filters: Any) -> dict[str, Any]:
    response = api.get("/api/restaurants", params=filters, headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def test_prep_plus_travel_gives_the_documented_eta(api: TestClient) -> None:
    menu = api.get("/api/restaurants/R085/menu", headers=login(api)).json()
    dish = next(dish for dish in menu["dishes"] if dish["id"] == "D2114")
    assert dish["eta_minutes"] == 19
    assert menu["eta_is_approximate"] is True


def test_exact_location_is_used_when_the_profile_has_one(api: TestClient) -> None:
    headers = login(api)
    place = RESTAURANTS["R085"]
    profile = {"city": "Bengaluru", "diet": "nonveg", "allergens": []}
    at_the_door = profile | {"lat": place["lat"], "lng": place["lng"]}
    api.put("/api/profile", json=at_the_door, headers=headers)
    menu = api.get("/api/restaurants/R085/menu", headers=headers).json()
    assert menu["eta_is_approximate"] is False
    for dish in menu["dishes"]:
        assert dish["eta_minutes"] == DISHES[dish["id"]]["prep_minutes"]


@pytest.mark.parametrize("profile_index", range(len(load_rows("intents.json"))))
def test_search_never_returns_an_unsafe_dish(api: TestClient, profile_index: int) -> None:
    profile = load_rows("intents.json")[profile_index]["profile"]
    headers = login(api, profile["city"], profile["diet"], *profile["allergens"])
    for restaurant in search(api, headers, limit=20)["restaurants"]:
        restaurant_id = restaurant["restaurant"]["id"]
        assert RESTAURANTS[restaurant_id]["is_open"]
        assert RESTAURANTS[restaurant_id]["city"] == profile["city"]
        for result in restaurant["top_dishes"]:
            dish = DISHES[result["id"]]
            assert not set(dish["allergens"]) & set(profile["allergens"])
            if profile["diet"] in ("veg", "jain"):
                assert dish["veg_type"] == "veg"
            if profile["diet"] == "jain":
                assert dish["jain_friendly"]


@pytest.mark.parametrize(
    ("diet", "allowed"),
    [
        ("veg", {"veg"}),
        ("jain", {"veg"}),
        ("eggetarian", {"veg", "egg"}),
        ("nonveg", {"veg", "egg", "nonveg"}),
    ],
)
def test_menu_marks_exactly_the_unsafe_dishes(
    api: TestClient, diet: str, allowed: set[str]
) -> None:
    headers = login(api, "Bengaluru", diet, "dairy")
    for restaurant_id in ("R001", "R007", "R085"):
        menu = api.get(f"/api/restaurants/{restaurant_id}/menu", headers=headers).json()
        assert len(menu["dishes"]) == 25
        for result in menu["dishes"]:
            dish = DISHES[result["id"]]
            safe = dish["veg_type"] in allowed and "dairy" not in dish["allergens"]
            if diet == "jain":
                safe = safe and dish["jain_friendly"]
            assert result["can_add"] == safe
            assert bool(result["blocked_reasons"]) != safe


def test_the_example_in_the_brief(api: TestClient) -> None:
    """Spicy, under 300, within 30 minutes, no peanuts, vegetarian."""
    headers = login(api, "Bengaluru", "veg", "peanut")
    filters = {"max_price": 300, "min_spice": 3}
    found = search(api, headers, **filters, max_eta_minutes=30, limit=20)

    assert sum(row["matching_dishes"] for row in found["restaurants"]) == 5
    for restaurant in found["restaurants"]:
        for dish in restaurant["top_dishes"]:
            assert dish["price"] <= 300 and dish["spice_level"] >= 3
            assert dish["eta_minutes"] <= 30
            assert "peanut" not in dish["allergens"]

    without_time = search(api, headers, **filters, limit=20)
    assert sum(row["matching_dishes"] for row in without_time["restaurants"]) == 60


def test_each_filter(api: TestClient) -> None:
    headers = login(api, "Mumbai")

    def dishes(**filters: Any) -> list[dict[str, Any]]:
        found = search(api, headers, limit=20, **filters)["restaurants"]
        assert found
        return [DISHES[dish["id"]] for row in found for dish in row["top_dishes"]]

    def restaurant(dish: dict[str, Any]) -> dict[str, Any]:
        return RESTAURANTS[dish["restaurant_id"]]

    assert all(restaurant(d)["cuisine"] == "Biryani" for d in dishes(cuisine="biryani"))
    assert all(d["veg_type"] == "veg" for d in dishes(veg_only=True))
    assert all(d["price"] <= 150 for d in dishes(max_price=150))
    assert all(restaurant(d)["rating"] >= 4.5 for d in dishes(min_rating=4.5))
    assert all(d["spice_level"] <= 1 for d in dishes(max_spice=1))
    assert all("Biryani" in d["name"] for d in dishes(query="CHICKEN biryani"))
    avoid = {"dairy", "tree_nut"}
    both = dishes(exclude_allergens=["Dairy", "tree nut"])
    assert all(not avoid & set(d["allergens"]) for d in both)


def test_empty_results_say_why(api: TestClient) -> None:
    headers = login(api, "Hyderabad", "veg", "soy")
    nothing = search(api, headers, cuisine="Chinese")
    assert nothing["restaurants"] == []
    assert "No open restaurant in Hyderabad" in nothing["message"]

    too_fast = search(api, headers, max_eta_minutes=1)
    fastest = int(too_fast["message"].split("takes ")[1].split()[0])
    assert search(api, headers, max_eta_minutes=fastest)["restaurants"]
    assert not search(api, headers, max_eta_minutes=fastest - 1)["restaurants"]


def test_closed_restaurant(api: TestClient) -> None:
    city = RESTAURANTS["R013"]["city"]
    headers = login(api, city)
    found = search(api, headers, limit=20)["restaurants"]
    assert "R013" not in [row["restaurant"]["id"] for row in found]

    menu = api.get("/api/restaurants/r013/menu", headers=headers).json()
    assert menu["restaurant"]["is_open"] is False
    assert all(not dish["can_add"] for dish in menu["dishes"])


def test_hidden_instructions_never_appear(api: TestClient) -> None:
    headers = login(api)
    for row in RESTAURANTS.values():
        reply = api.get(f"/api/restaurants/{row['id']}/menu", headers=headers).text
        assert "description" not in reply
        assert row["description"] not in reply


def test_bad_requests(api: TestClient) -> None:
    headers = login(api)
    assert api.get("/api/restaurants").status_code == 401
    assert api.get("/api/restaurants/R001/menu").status_code == 401
    for bad in (
        {"max_prise": 300},  # misspelt filter
        {"cuisine": "Martian"},
        {"exclude_allergens": "kiwi"},
        {"max_price": 0},
        {"limit": 1000},
        {"min_rating": "nan"},
    ):
        response = api.get("/api/restaurants", params=bad, headers=headers)
        assert response.status_code == 422, bad

    missing = api.get("/api/restaurants/R999/menu", headers=headers)
    assert (missing.status_code, error_code(missing)) == (404, "RESTAURANT_NOT_FOUND")
    assert api.get("/api/restaurants/%00/menu", headers=headers).status_code == 422


@pytest.mark.parametrize(
    ("hours", "now", "expected"),
    [
        ("10:00-23:00", time(9, 59), False),
        ("10:00-23:00", time(10, 0), True),
        ("10:00-23:00", time(23, 0), False),
        ("18:00-02:00", time(23, 30), True),
        ("18:00-02:00", time(1, 59), True),
        ("18:00-02:00", time(2, 0), False),
        ("18:00-02:00", time(12, 0), False),
    ],
)
def test_open_hours(hours: str, now: time, expected: bool) -> None:
    assert is_within_hours(hours, now) is expected
