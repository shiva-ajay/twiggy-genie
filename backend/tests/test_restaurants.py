"""Search and menus, checked against the JSON files rather than our own code."""

from datetime import time
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.db.models import Dish
from app.db.seed import load_rows
from app.services.catalog_service import (
    KINDS_OF_FOOD,
    correct_spelling,
    is_within_hours,
    remove_punctuation,
)
from tests.test_accounts import bearer, error_code

RESTAURANTS = {row["id"]: row for row in load_rows("restaurants.json")}
DISHES = {row["id"]: row for row in load_rows("dishes.json")}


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


def test_pages_together_are_the_whole_list(api: TestClient) -> None:
    headers = login(api)
    everything = search(api, headers, limit=20)
    pages = []
    for offset in range(0, everything["total_restaurants"], 6):
        page = search(api, headers, limit=6, offset=offset)
        assert page["total_restaurants"] == everything["total_restaurants"]
        assert len(page["restaurants"]) <= 6
        pages += page["restaurants"]
    assert pages == everything["restaurants"]  # nothing missing, nothing twice

    after_the_end = search(api, headers, offset=1000)
    assert after_the_end["restaurants"] == []
    assert after_the_end["message"] is None


@pytest.mark.parametrize("city", ["Bengaluru", "Chennai", "Delhi"])
def test_a_dish_shows_exactly_the_restaurants_that_serve_it(
    api: TestClient, city: str
) -> None:
    found = search(api, login(api, city), dish="DOSA", limit=20)
    expected: dict[str, list[int]] = {}
    for dish in DISHES.values():
        restaurant = RESTAURANTS[dish["restaurant_id"]]
        if "Dosa" in dish["name"] and restaurant["is_open"] and restaurant["city"] == city:
            expected.setdefault(restaurant["id"], []).append(dish["price"])

    assert {row["restaurant"]["id"] for row in found["restaurants"]} == set(expected)
    for row in found["restaurants"]:
        prices = expected[row["restaurant"]["id"]]
        assert row["matching_dishes"] == len(prices)
        assert row["lowest_price"] == min(prices)
        assert all("Dosa" in dish["name"] for dish in row["top_dishes"])


def test_sorting(api: TestClient) -> None:
    headers = login(api)
    by_time = search(api, headers, sort="time", limit=20)["restaurants"]
    times = [row["fastest_eta_minutes"] for row in by_time]
    assert times == sorted(times)
    by_price = search(api, headers, sort="price", limit=20)["restaurants"]
    prices = [row["lowest_price"] for row in by_price]
    assert prices == sorted(prices)
    for row in by_price:  # the cheapest dish itself is shown too
        assert row["top_dishes"][0]["price"] == row["lowest_price"]
    nearest = search(api, headers, sort="distance", limit=20)["restaurants"]
    distances = [row["restaurant"]["distance_km"] for row in nearest]
    assert distances == sorted(distances)


@pytest.mark.parametrize(
    ("diet", "allergens"),
    [("nonveg", []), ("nonveg", ["dairy", "peanut"]), ("veg", ["gluten"]), ("jain", ["soy"])],
)
def test_choices_are_exactly_what_the_user_can_eat(
    api: TestClient, diet: str, allergens: list[str]
) -> None:
    dishes, cuisines = set(), set()
    for dish in DISHES.values():
        restaurant = RESTAURANTS[dish["restaurant_id"]]
        if restaurant["city"] != "Bengaluru" or not restaurant["is_open"]:
            continue
        if set(dish["allergens"]) & set(allergens):
            continue
        if diet in ("veg", "jain") and dish["veg_type"] != "veg":
            continue
        if diet == "jain" and not dish["jain_friendly"]:
            continue
        dishes.add(dish["name"].split(" (")[0])
        cuisines.add(restaurant["cuisine"])

    headers = login(api, "Bengaluru", diet, *allergens)
    choices = api.get("/api/restaurants/choices", headers=headers).json()
    assert set(choices["dishes"]) == dishes
    assert set(choices["cuisines"]) == cuisines
    if "dairy" in allergens:
        assert not any("Paneer" in name for name in choices["dishes"])


def test_empty_results_say_why(api: TestClient) -> None:
    headers = login(api, "Hyderabad", "veg", "soy")
    nothing = search(api, headers, cuisine="Chinese")
    assert nothing["restaurants"] == []
    assert 'Nobody in Hyderabad sells "Chinese"' in nothing["message"]

    too_fast = search(api, headers, max_eta_minutes=1)
    fastest = int(too_fast["message"].split("takes ")[1].split()[0])
    assert search(api, headers, max_eta_minutes=fastest)["restaurants"]
    assert not search(api, headers, max_eta_minutes=fastest - 1)["restaurants"]


def test_a_dish_and_its_restaurant_can_be_searched_together(api: TestClient) -> None:
    headers = login(api, "Hyderabad")
    for query in ("chettinad chicken dosa darbar 58", "Dosa Darbar Chettinad Chicken"):
        found = search(api, headers, query=query)["restaurants"]
        assert [row["restaurant"]["id"] for row in found] == ["R058"]
        for dish in found[0]["top_dishes"]:
            assert "Chettinad Chicken" in dish["name"]


@pytest.mark.parametrize(
    ("user", "filters", "words"),
    [
        (("Delhi", "nonveg"), {"query": "chicken biryani"}, 'Delhi sells "chicken biryani"'),
        (("Mumbai", "veg"), {"cuisine": "Desserts", "max_price": 150}, 'Mumbai sells "Desserts"'),
        (("Bengaluru", "jain"), {"query": "masala dosa"}, "allergies: Not Jain-friendly."),
        (("Bengaluru", "nonveg", "egg"), {"query": "egg fried rice"}, "Contains egg"),
        (("Bengaluru", "veg"), {"query": "idli", "max_price": 5}, "not within these filters"),
    ],
)
def test_an_empty_search_gives_the_real_reason(
    api: TestClient, user: tuple[str, ...], filters: dict[str, Any], words: str
) -> None:
    result = search(api, login(api, *user), **filters)
    assert result["restaurants"] == []
    assert words in result["message"]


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


def test_a_guest_can_look_at_the_food(api: TestClient) -> None:
    """Without a token: the same food as a new user in Hyderabad who eats everything."""
    user = login(api, city="Hyderabad", diet="nonveg")
    for path in ("", "?dish=dosa&sort=price", "/choices", "/R004/menu"):
        guest_reply = api.get(f"/api/restaurants{path}")
        assert guest_reply.status_code == 200
        assert guest_reply.json() == api.get(f"/api/restaurants{path}", headers=user).json()


def test_a_guest_can_only_look(api: TestClient) -> None:
    for method, path in [
        ("GET", "/api/cart"),
        ("POST", "/api/cart/items"),
        ("DELETE", "/api/cart/allergens/peanut"),
        ("POST", "/api/orders/preview"),
        ("POST", "/api/orders"),
        ("GET", "/api/orders"),
        ("GET", "/api/profile"),
        ("GET", "/api/conversations"),
        ("POST", "/api/chat"),
        ("POST", "/mcp"),
    ]:
        assert api.request(method, path, json={}).status_code == 401, path


def test_a_bad_token_is_not_a_guest(api: TestClient) -> None:
    """Otherwise someone whose login expired would see food that is unsafe for them."""
    assert api.get("/api/restaurants", headers=bearer("bad-token")).status_code == 401


def test_bad_requests(api: TestClient) -> None:
    headers = login(api)
    for bad in (
        {"max_prise": 300},  # misspelt filter
        {"cuisine": "Martian"},
        {"exclude_allergens": "kiwi"},
        {"max_price": 0},
        {"limit": 1000},
        {"offset": -1},
        {"sort": "newest"},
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


@pytest.mark.parametrize(
    "query", ["Urban Junction 52", "urban junction", "dosa from urban junction 52"]
)
def test_search_says_that_a_restaurant_is_closed(api: TestClient, query: str) -> None:
    result = search(api, login(api, "Hyderabad"), query=query)
    assert result["restaurants"] == []
    assert result["message"] == (
        "Urban Junction 52 is closed right now. Choose another restaurant."
    )


@pytest.mark.parametrize(
    ("city", "query"),
    [
        ("Pune", "Urban Junction 52"),  # closed, but in another city
        ("Hyderabad", "junction"),  # too vague
        ("Hyderabad", "pizza"),
    ],
)
def test_other_searches_never_mention_a_closed_restaurant(
    api: TestClient, city: str, query: str
) -> None:
    result = search(api, login(api, city), query=query)
    assert "is closed right now" not in (result["message"] or "")


def test_an_open_restaurant_with_the_same_name_is_shown(api: TestClient) -> None:
    result = search(api, login(api, "Delhi"), query="sweet kitchen")  # 39 is closed, 81 is open
    assert [r["restaurant"]["name"] for r in result["restaurants"]] == ["Sweet Kitchen 81"]
    assert result["message"] is None


def test_allergy_from_the_chat_is_used_in_search_and_menus(api: TestClient) -> None:
    headers = login(api)
    filters = {"query": "lemon rice", "limit": 20}
    assert search(api, headers, **filters)["total_restaurants"] > 0

    # Genie saves the allergy on the cart when it adds a dish.
    body = {"dish_id": "D2114", "exclude_allergens": ["peanut"]}
    assert api.post("/api/cart/items", json=body, headers=headers).status_code == 200

    # Nobody sends the allergy again below.
    assert search(api, headers, **filters)["total_restaurants"] == 0
    choices = api.get("/api/restaurants/choices", headers=headers).json()
    assert "Lemon Rice" not in choices["dishes"]
    menu = api.get("/api/restaurants/R085/menu", headers=headers).json()
    for dish in menu["dishes"]:
        assert dish["can_add"] == ("peanut" not in dish["allergens"])

    # Another user is not affected.
    assert search(api, login(api), **filters)["total_restaurants"] > 0


@pytest.mark.parametrize(
    ("typed", "corrected"),
    [
        ("dosas", "dosa"),
        ("dhosa", "dosa"),
        ("idly", "idli"),
        ("Masala Dosas", "masala dosa"),
        ("masala-dosa!", None),  # only punctuation, so there is nothing to tell the user
    ],
)
def test_search_corrects_spelling(api: TestClient, typed: str, corrected: str | None) -> None:
    headers = login(api)
    found = search(api, headers, query=typed, limit=20)
    assert found["corrected_query"] == corrected
    assert found["restaurants"] == (
        search(api, headers, query=corrected or "masala dosa", limit=20)["restaurants"]
    )
    assert found["restaurants"]


@pytest.mark.parametrize(
    ("query", "kind"),
    [("snacks", "snacks"), ("Snack", "snacks"), ("starter", "starters"),
     ("breakfast", "breakfast"), ("sweets", "sweets")],
)  # fmt: skip
def test_everyday_words_find_real_dishes(api: TestClient, query: str, kind: str) -> None:
    found = search(api, login(api), query=query, limit=20)
    assert found["restaurants"] and found["corrected_query"] is None
    for result in found["restaurants"]:
        for dish in result["top_dishes"]:
            assert dish["name"].split(" (")[0] in KINDS_OF_FOOD[kind]


def test_everyday_words_keep_the_allergy_check(api: TestClient) -> None:
    found = search(api, login(api, "Bengaluru", "nonveg", "peanut"), query="sweets", limit=20)
    names = [dish["name"] for r in found["restaurants"] for dish in r["top_dishes"]]
    assert names and not any("Peanut Chikki" in name for name in names)


def test_kinds_of_food_name_only_real_dishes() -> None:
    real_names = {dish["name"].split(" (")[0] for dish in DISHES.values()}
    for names in KINDS_OF_FOOD.values():
        assert set(names) <= real_names


@pytest.mark.parametrize("query", ["pizza", "burger", "cake", "momos", "!!!"])
def test_search_does_not_guess_other_food(api: TestClient, query: str) -> None:
    found = search(api, login(api), query=query)
    assert (found["restaurants"], found["corrected_query"]) == ([], None)


def test_a_search_of_only_spaces_shows_everything(api: TestClient) -> None:
    headers = login(api)
    assert search(api, headers, query="  ") == search(api, headers)


def test_real_names_are_never_corrected() -> None:
    dishes = [Dish(name=row["name"]) for row in DISHES.values()]
    for row in [*RESTAURANTS.values(), *DISHES.values()]:
        name = remove_punctuation(row["name"])
        # Without the restaurants, their own names look unknown: the hardest case.
        assert correct_spelling(name, [], dishes) == name
