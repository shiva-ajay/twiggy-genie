from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.test_accounts import error_code
from tests.test_restaurants import DISHES, RESTAURANTS, login


def find_dish(city: str, **wanted: Any) -> dict[str, Any]:
    """The first dish at an open restaurant in this city with these values."""
    for dish in DISHES.values():
        place = RESTAURANTS[dish["restaurant_id"]]
        if place["city"] == city and place["is_open"]:
            if all(dish[name] == value for name, value in wanted.items()):
                return dish
    raise AssertionError(f"No dish with {wanted}")


def change(api: TestClient, headers: dict[str, str], dish_id: str, **data: Any) -> Any:
    return api.post("/api/cart/items", json={"dish_id": dish_id, **data}, headers=headers)


def view(api: TestClient, headers: dict[str, str]) -> dict[str, Any]:
    return api.get("/api/cart", headers=headers).json()


def test_add_set_and_remove(api: TestClient) -> None:
    headers = login(api)
    assert view(api, headers)["items"] == []

    price = DISHES["D2114"]["price"]
    cart = change(api, headers, "d2114").json()
    assert cart["restaurant_id"] == "R085"
    assert cart["total"] == price
    assert cart["eta_minutes"] == 19

    assert change(api, headers, "D2114", quantity=2).json()["total"] == price * 3
    assert change(api, headers, "D2114", mode="set", quantity=2).json()["total"] == price * 2
    assert view(api, headers)["items"][0]["quantity"] == 2

    empty = change(api, headers, "D2114", mode="set", quantity=0).json()
    assert (empty["items"], empty["total"], empty["restaurant_id"]) == ([], 0, None)


def test_eta_uses_the_slowest_dish(api: TestClient) -> None:
    headers = login(api)
    dishes = [dish for dish in DISHES.values() if dish["restaurant_id"] == "R085"]
    fastest = min(dishes, key=lambda dish: dish["prep_minutes"])
    slowest = max(dishes, key=lambda dish: dish["prep_minutes"])
    first = change(api, headers, fastest["id"]).json()["eta_minutes"]
    both = change(api, headers, slowest["id"]).json()["eta_minutes"]
    assert both - first == slowest["prep_minutes"] - fastest["prep_minutes"]


def test_unsafe_dishes_are_refused(api: TestClient) -> None:
    peanut = find_dish("Pune", allergens=["peanut"], veg_type="veg")["id"]
    meat = find_dish("Pune", veg_type="nonveg", allergens=[])["id"]
    egg = find_dish("Pune", veg_type="egg")["id"]
    not_jain = find_dish("Pune", veg_type="veg", jain_friendly=False, allergens=[])["id"]

    cases = [
        (login(api, "Pune", "nonveg", "peanut"), peanut, "ALLERGEN_BLOCKED"),
        (login(api, "Pune", "nonveg", "egg"), egg, "ALLERGEN_BLOCKED"),
        (login(api, "Pune", "veg"), meat, "DIET_BLOCKED"),
        (login(api, "Pune", "veg"), egg, "DIET_BLOCKED"),
        (login(api, "Pune", "eggetarian"), meat, "DIET_BLOCKED"),
        (login(api, "Pune", "jain"), not_jain, "DIET_BLOCKED"),
    ]
    for headers, dish_id, code in cases:
        for mode in ("add", "set"):
            response = change(api, headers, dish_id, mode=mode)
            assert (response.status_code, error_code(response)) == (409, code)
        assert view(api, headers)["items"] == []


def test_allergen_from_chat_is_remembered(api: TestClient) -> None:
    headers = login(api, "Pune")
    peanut = find_dish("Pune", allergens=["peanut"])
    safe = next(
        dish["id"]
        for dish in DISHES.values()
        if dish["restaurant_id"] == peanut["restaurant_id"]
        and "peanut" not in dish["allergens"]
    )

    cart = change(api, headers, safe, exclude_allergens=["Peanut"]).json()
    assert cart["extra_allergens"] == ["peanut"]
    assert error_code(change(api, headers, peanut["id"])) == "ALLERGEN_BLOCKED"


def test_allergen_from_chat_is_kept_when_the_dish_is_not(api: TestClient) -> None:
    peanut = find_dish("Bengaluru", restaurant_id="R085", allergens=["peanut"])["id"]

    # The dish it came with is refused.
    headers = login(api)
    refused = change(api, headers, peanut, exclude_allergens=["peanut"])
    assert error_code(refused) == "ALLERGEN_BLOCKED"
    assert view(api, headers)["items"] == []
    assert error_code(change(api, headers, peanut)) == "ALLERGEN_BLOCKED"

    # The dish it came with is being removed.
    headers = login(api)
    change(api, headers, peanut)
    removed = change(
        api, headers, peanut, mode="set", quantity=0, exclude_allergens=["peanut"]
    ).json()
    assert (removed["items"], removed["extra_allergens"]) == ([], ["peanut"])
    assert error_code(change(api, headers, peanut)) == "ALLERGEN_BLOCKED"


def test_user_can_remove_a_friends_allergy(api: TestClient) -> None:
    headers = login(api, "Bengaluru", "nonveg", "tree_nut")
    other_user = login(api)
    for user in (headers, other_user):
        change(api, user, "D2114", exclude_allergens=["peanut", "tree_nut"])
    preview = api.post("/api/orders/preview", headers=headers).json()

    for allergen in ("peanut", "tree_nut"):
        cart = api.delete(f"/api/cart/allergens/{allergen}", headers=headers).json()
    assert cart["extra_allergens"] == []
    assert len(cart["items"]) == 1  # the dishes stay
    order = {"confirmation_id": preview["confirmation_id"]}
    assert api.post("/api/orders", json=order, headers=headers).status_code == 409

    peanut = find_dish("Bengaluru", restaurant_id="R085", allergens=["peanut"])["id"]
    assert change(api, headers, peanut).status_code == 200
    # Tree nut is in the profile too, so a dish with it is still refused.
    assert error_code(change(api, headers, "D2107")) == "ALLERGEN_BLOCKED"
    assert view(api, other_user)["extra_allergens"] == ["peanut", "tree_nut"]

    assert api.delete("/api/cart/allergens/fish", headers=headers).status_code == 422
    assert api.delete("/api/cart/allergens/peanut").status_code == 401


def test_simultaneous_allergies_are_all_kept(api: TestClient) -> None:
    headers = login(api)
    allergens = ["dairy", "egg", "peanut", "shellfish", "soy", "tree_nut"]

    def add(allergen: str) -> int:
        reply = change(api, headers, "D2114", exclude_allergens=[allergen])
        return reply.status_code

    with ThreadPoolExecutor(6) as pool:
        assert list(pool.map(add, allergens)) == [200] * 6
    cart = view(api, headers)
    assert cart["extra_allergens"] == allergens
    assert cart["items"][0]["quantity"] == 6


def test_closed_and_faraway_restaurants(api: TestClient) -> None:
    closed = next(d for d in DISHES.values() if d["restaurant_id"] == "R013")["id"]
    headers = login(api, RESTAURANTS["R013"]["city"])
    assert error_code(change(api, headers, closed)) == "RESTAURANT_CLOSED"

    faraway = find_dish("Delhi")
    headers = login(api, "Pune")
    cart = change(api, headers, faraway["id"]).json()
    assert "is in Delhi and doesn't deliver to Pune" in cart["problems"][0]
    menu = f"/api/restaurants/{faraway['restaurant_id']}/menu"
    reply = api.get(menu, headers=headers).json()
    assert reply["message"] == cart["problems"][0]
    assert all(d["can_add"] for d in reply["dishes"])
    assert api.get(menu, headers=login(api, "Delhi")).json()["message"] is None


def test_one_restaurant_per_cart(api: TestClient) -> None:
    headers = login(api, "Pune")
    first = find_dish("Pune")
    other = next(
        dish
        for dish in DISHES.values()
        if dish["restaurant_id"] != first["restaurant_id"]
        and RESTAURANTS[dish["restaurant_id"]]["city"] == "Pune"
        and RESTAURANTS[dish["restaurant_id"]]["is_open"]
    )
    change(api, headers, first["id"])
    assert error_code(change(api, headers, other["id"])) == "CART_RESTAURANT_CONFLICT"
    assert view(api, headers)["items"][0]["dish_id"] == first["id"]

    cart = change(api, headers, other["id"], replace_cart=True).json()
    assert [item["dish_id"] for item in cart["items"]] == [other["id"]]


def test_refused_replacement_keeps_the_old_cart(api: TestClient) -> None:
    headers = login(api, "Pune", "nonveg", "peanut")
    safe = find_dish("Pune", allergens=[])
    change(api, headers, safe["id"])
    peanut = next(
        dish
        for dish in DISHES.values()
        if "peanut" in dish["allergens"]
        and dish["restaurant_id"] != safe["restaurant_id"]
        and RESTAURANTS[dish["restaurant_id"]]["city"] == "Pune"
        and RESTAURANTS[dish["restaurant_id"]]["is_open"]
    )
    refused = change(api, headers, peanut["id"], replace_cart=True)
    assert error_code(refused) == "ALLERGEN_BLOCKED"
    assert view(api, headers)["items"][0]["dish_id"] == safe["id"]


def test_new_allergy_shows_a_problem_and_can_be_removed(api: TestClient) -> None:
    headers = login(api, "Pune")
    peanut = find_dish("Pune", allergens=["peanut"])
    change(api, headers, peanut["id"])
    assert view(api, headers)["problems"] == []

    profile = {"city": "Pune", "diet": "nonveg", "allergens": ["peanut"]}
    api.put("/api/profile", json=profile, headers=headers)
    assert view(api, headers)["problems"] == [f"{peanut['name']}: Contains peanut"]
    removed = change(api, headers, peanut["id"], mode="set", quantity=0)
    assert removed.json()["items"] == []


def test_changing_city_empties_the_cart(api: TestClient) -> None:
    headers = login(api, "Hyderabad")
    change(api, headers, find_dish("Hyderabad")["id"], exclude_allergens=["peanut"])
    profile = {"city": "Hyderabad", "diet": "nonveg", "allergens": []}
    api.put("/api/profile", json=profile | {"address": "1 New Street"}, headers=headers)
    assert len(view(api, headers)["items"]) == 1  # another street in the same city
    preview = api.post("/api/orders/preview", headers=headers).json()

    api.put("/api/profile", json=profile | {"city": "Bengaluru"}, headers=headers)
    cart = view(api, headers)
    assert cart["items"] == [] and cart["restaurant_name"] is None
    assert cart["extra_allergens"] == ["peanut"]  # an allergy is never forgotten
    order = {"confirmation_id": preview["confirmation_id"]}
    assert api.post("/api/orders", json=order, headers=headers).status_code == 409

    added = change(api, headers, find_dish("Bengaluru", allergens=[])["id"])
    assert added.status_code == 200


def test_budget_and_high_value_warnings(api: TestClient) -> None:
    headers = login(api, "Pune")
    dish = find_dish("Pune")
    profile = {"city": "Pune", "diet": "nonveg", "allergens": []}
    budget = profile | {"default_budget": dish["price"]}
    api.put("/api/profile", json=budget, headers=headers)

    exact = " ".join(change(api, headers, dish["id"]).json()["warnings"])
    assert "budget" not in exact and "second confirmation" not in exact
    many = " ".join(change(api, headers, dish["id"], quantity=49).json()["warnings"])
    assert "budget" in many and "second confirmation" in many


def test_quantity_limits(api: TestClient) -> None:
    headers = login(api)
    assert change(api, headers, "D2114", quantity=50).status_code == 200
    assert error_code(change(api, headers, "D2114")) == "QUANTITY_TOO_HIGH"
    for quantity in (-1, 0, 51, 1.5):
        assert change(api, headers, "D2114", quantity=quantity).status_code == 422
    assert view(api, headers)["items"][0]["quantity"] == 50


def test_simultaneous_changes_are_all_counted(api: TestClient) -> None:
    headers = login(api)
    with ThreadPoolExecutor(8) as pool:
        replies = list(pool.map(lambda _: change(api, headers, "D2114"), range(8)))
    assert [reply.status_code for reply in replies] == [200] * 8
    assert view(api, headers)["items"][0]["quantity"] == 8


def test_carts_are_private_and_need_a_token(api: TestClient) -> None:
    first, second = login(api), login(api)
    change(api, first, "D2114")
    assert view(api, second)["items"] == []
    assert api.get("/api/cart").status_code == 401
    assert api.post("/api/cart/items", json={"dish_id": "D2114"}).status_code == 401


@pytest.mark.parametrize("dish_id", ["D9999", "R001", "", "D1\x00", "D1' OR 1=1"])
def test_unknown_dishes(api: TestClient, dish_id: str) -> None:
    response = change(api, login(api), dish_id)
    assert response.status_code == (404 if dish_id == "D9999" else 422)
