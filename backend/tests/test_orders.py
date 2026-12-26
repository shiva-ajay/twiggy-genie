import math
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from app.db.models import Order
from app.services.order_service import get_minutes_left, get_status
from tests.test_accounts import error_code
from tests.test_cart import change, find_dish, view
from tests.test_restaurants import DISHES, RESTAURANTS, login

PRICE = DISHES["D2114"]["price"]  # 272


def preview(api: TestClient, headers: dict[str, str]) -> Any:
    return api.post("/api/orders/preview", headers=headers)


def place(api: TestClient, headers: dict[str, str], confirmation_id: str, *agreed: str) -> Any:
    body = {"confirmation_id": confirmation_id, "acknowledgements": agreed}
    return api.post("/api/orders", json=body, headers=headers)


def ready(api: TestClient, quantity: int = 1) -> tuple[dict[str, str], str]:
    """A user with a dish in the cart and a preview."""
    headers = login(api)
    change(api, headers, "D2114", quantity=quantity)
    return headers, preview(api, headers).json()["confirmation_id"]


def set_profile(api: TestClient, headers: dict[str, str], **changes: Any) -> None:
    profile = {"city": "Bengaluru", "diet": "nonveg", "allergens": []} | changes
    assert api.put("/api/profile", json=profile, headers=headers).status_code == 200


def run_sql(database: Engine, statement: str) -> None:
    with database.begin() as connection:
        connection.execute(text(statement))


def count_orders(database: Engine) -> int:
    with database.connect() as connection:
        return connection.scalar(text("SELECT count(*) FROM orders"))


def test_full_order(api: TestClient) -> None:
    headers = login(api)
    set_profile(api, headers, address="12 MG Road")
    change(api, headers, "D2114", quantity=2)

    shown = preview(api, headers).json()
    assert shown["cart"]["total"] == PRICE * 2
    assert (shown["address"], shown["address_note"]) == ("12 MG Road", None)
    assert shown["required_acknowledgements"] == []

    placed = place(api, headers, shown["confirmation_id"])
    assert placed.status_code == 201
    order = placed.json()
    assert (order["status"], order["total"]) == ("PLACED", PRICE * 2)
    assert order["eta_minutes"] == shown["cart"]["eta_minutes"] == 19
    assert order["address"] == "12 MG Road"
    assert order["items"] == shown["cart"]["items"]
    assert view(api, headers)["items"] == []  # a new, empty cart

    tracked = api.get(f"/api/orders/{order['id']}", headers=headers).json()
    assert tracked["id"] == order["id"]


def test_preview_needs_a_cart(api: TestClient) -> None:
    headers = login(api)
    assert error_code(preview(api, headers)) == "CART_EMPTY"
    change(api, headers, "D2114")
    change(api, headers, "D2114", mode="set", quantity=0)
    assert error_code(preview(api, headers)) == "CART_EMPTY"


def test_no_order_without_a_valid_confirmation(api: TestClient, database: Engine) -> None:
    headers, confirmation_id = ready(api)
    assert api.post("/api/orders", json={}, headers=headers).status_code == 422
    assert error_code(place(api, headers, "made-up")) == "CONFIRMATION_INVALID"

    other_user = login(api)
    assert error_code(place(api, other_user, confirmation_id)) == "CONFIRMATION_INVALID"

    run_sql(database, "UPDATE confirmations SET expires_at = now()")
    assert error_code(place(api, headers, confirmation_id)) == "CONFIRMATION_EXPIRED"
    assert count_orders(database) == 0


def test_confirmation_works_only_once(api: TestClient, database: Engine) -> None:
    headers, confirmation_id = ready(api)
    with ThreadPoolExecutor(8) as pool:
        replies = list(pool.map(lambda _: place(api, headers, confirmation_id), range(8)))
    assert sorted(reply.status_code for reply in replies) == [201] + [409] * 7
    assert error_code(place(api, headers, confirmation_id)) == "CONFIRMATION_USED"
    assert count_orders(database) == 1


def test_two_previews_of_one_cart_make_one_order(api: TestClient, database: Engine) -> None:
    headers, first = ready(api)
    second = preview(api, headers).json()["confirmation_id"]
    with ThreadPoolExecutor(2) as pool:
        replies = list(pool.map(lambda item: place(api, headers, item), [first, second]))
    assert sorted(reply.status_code for reply in replies) == [201, 409]
    assert count_orders(database) == 1


def test_changes_after_the_preview_cancel_it(api: TestClient, database: Engine) -> None:
    headers, confirmation_id = ready(api)
    change(api, headers, "D2114")
    assert error_code(place(api, headers, confirmation_id)) == "CART_CHANGED"

    headers, confirmation_id = ready(api)
    set_profile(api, headers, address="A new address")
    assert error_code(place(api, headers, confirmation_id)) == "CART_CHANGED"
    assert count_orders(database) == 0


def test_new_allergy_or_diet_blocks_the_order(api: TestClient) -> None:
    headers = login(api, "Pune")
    peanut = find_dish("Pune", allergens=["peanut"], veg_type="veg")
    change(api, headers, peanut["id"])
    set_profile(api, headers, city="Pune", allergens=["peanut"])
    assert error_code(preview(api, headers)) == "ALLERGEN_BLOCKED"

    headers = login(api, "Pune")
    change(api, headers, find_dish("Pune", veg_type="nonveg")["id"])
    set_profile(api, headers, city="Pune", diet="veg")
    assert error_code(preview(api, headers)) == "DIET_BLOCKED"


def test_an_order_without_an_address_says_where_it_goes(api: TestClient) -> None:
    headers = login(api)  # like the organisers' test users, it has no address
    change(api, headers, "D2114")
    shown = preview(api, headers).json()
    assert shown["address"] is None
    assert "goes to the centre of Bengaluru" in shown["address_note"]
    assert place(api, headers, shown["confirmation_id"]).status_code == 201

    restaurant = RESTAURANTS["R085"]
    set_profile(api, headers, lat=restaurant["lat"], lng=restaurant["lng"])
    change(api, headers, "D2114")
    assert "goes to the saved map location" in preview(api, headers).json()["address_note"]


def test_another_city_is_too_far_to_deliver(api: TestClient, database: Engine) -> None:
    headers = login(api, "Pune")
    assert change(api, headers, "D0001").status_code == 200  # Bengaluru
    assert error_code(preview(api, headers)) == "TOO_FAR_TO_DELIVER"

    # The user moves to another city after the preview.
    headers, confirmation_id = ready(api)
    run_sql(database, "UPDATE profiles SET city = 'Pune'")
    assert error_code(place(api, headers, confirmation_id)) == "TOO_FAR_TO_DELIVER"
    assert count_orders(database) == 0


@pytest.mark.parametrize(
    ("lat", "lng"),
    [(17.3892, 78.4804), (0, 0), (13.9, 77.59)],  # Hyderabad, the sea, 100 km north
)
def test_a_wrong_map_location_is_too_far(
    api: TestClient, database: Engine, lat: float, lng: float
) -> None:
    headers, confirmation_id = ready(api)  # in Bengaluru
    run_sql(database, f"UPDATE profiles SET lat = {lat}, lng = {lng}")
    # Without a new preview, the order is refused too.
    assert error_code(place(api, headers, confirmation_id)) == "TOO_FAR_TO_DELIVER"
    assert error_code(preview(api, headers)) == "TOO_FAR_TO_DELIVER"
    assert count_orders(database) == 0

    cart = api.get("/api/cart", headers=headers).json()
    assert "too far from your saved location" in cart["problems"][0]
    found = api.get("/api/restaurants", headers=headers).json()
    assert found["restaurants"] == []
    assert "Check the location in your profile" in found["message"]


def test_the_edge_of_the_city_can_still_order(api: TestClient, database: Engine) -> None:
    for place_in_city in RESTAURANTS.values():  # as if the user lived at each restaurant
        if place_in_city["city"] == "Bengaluru":
            headers, confirmation_id = ready(api)
            location = f"lat = {place_in_city['lat']}, lng = {place_in_city['lng']}"
            run_sql(database, f"UPDATE profiles SET {location}")
            assert place(api, headers, confirmation_id).status_code == 201


def test_restaurant_that_closes_after_the_preview(api: TestClient, database: Engine) -> None:
    headers, confirmation_id = ready(api)
    run_sql(database, "UPDATE restaurants SET is_open = false WHERE id = 'R085'")
    try:
        assert error_code(place(api, headers, confirmation_id)) == "RESTAURANT_CLOSED"
        assert error_code(preview(api, headers)) == "RESTAURANT_CLOSED"
    finally:
        run_sql(database, "UPDATE restaurants SET is_open = true WHERE id = 'R085'")
    assert place(api, headers, confirmation_id).status_code == 201


def test_second_confirmation_starts_above_2000(api: TestClient, database: Engine) -> None:
    run_sql(database, "UPDATE dishes SET price = 1000 WHERE id = 'D2114'")
    try:
        headers, confirmation_id = ready(api, quantity=2)
        assert place(api, headers, confirmation_id).status_code == 201  # exactly 2000

        run_sql(database, "UPDATE dishes SET price = 2001 WHERE id = 'D2114'")
        headers, confirmation_id = ready(api)
        refused = place(api, headers, confirmation_id)
        assert error_code(refused) == "ACKNOWLEDGEMENT_REQUIRED"
        assert "high_value" in refused.json()["error"]["message"]
        # The refusal doesn't use up the confirmation.
        assert place(api, headers, confirmation_id, "high_value").status_code == 201
    finally:
        run_sql(database, f"UPDATE dishes SET price = {PRICE} WHERE id = 'D2114'")


def test_over_budget_needs_agreement(api: TestClient) -> None:
    headers = login(api)
    set_profile(api, headers, default_budget=PRICE)
    change(api, headers, "D2114")
    assert preview(api, headers).json()["required_acknowledgements"] == []

    change(api, headers, "D2114", quantity=9)
    shown = preview(api, headers).json()
    assert shown["required_acknowledgements"] == ["high_value", "over_budget"]
    confirmation_id = shown["confirmation_id"]
    for agreed in ([], ["high_value"], ["over_budget"]):
        refused = place(api, headers, confirmation_id, *agreed)
        assert error_code(refused) == "ACKNOWLEDGEMENT_REQUIRED"
    both = place(api, headers, confirmation_id, "high_value", "over_budget")
    assert both.status_code == 201


def test_status_follows_the_clock() -> None:
    placed_at = datetime(2026, 12, 25, 12, 0, tzinfo=UTC)
    order = Order(placed_at=placed_at, prep_minutes=12, travel_minutes=7)
    # SIM_SPEED is 10, so 6 real seconds are 1 simulated minute.
    expected = [
        (0, "PLACED", 19),
        (0.9, "PLACED", 19),
        (1, "ACCEPTED", 18),
        (2, "PREPARING", 17),
        (11.9, "PREPARING", 8),
        (12, "OUT_FOR_DELIVERY", 7),
        (18.9, "OUT_FOR_DELIVERY", 1),
        (19, "DELIVERED", 0),
        (5000, "DELIVERED", 0),
    ]
    for minutes, status, left in expected:
        now = placed_at + timedelta(seconds=minutes * 6)
        assert (get_status(order, now), get_minutes_left(order, now)) == (status, left)


@pytest.mark.parametrize(
    ("seconds_ago", "status", "allowed"),
    [
        (0, "PLACED", True),
        (8, "ACCEPTED", True),
        (30, "PREPARING", True),
        (90, "OUT_FOR_DELIVERY", False),
        (600, "DELIVERED", False),
    ],
)
def test_cancel(
    api: TestClient, database: Engine, seconds_ago: int, status: str, allowed: bool
) -> None:
    headers, confirmation_id = ready(api)
    order_id = place(api, headers, confirmation_id).json()["id"]
    run_sql(database, f"UPDATE orders SET placed_at = now() - interval '{seconds_ago} s'")

    before = api.get(f"/api/orders/{order_id}", headers=headers).json()
    assert (before["status"], before["can_cancel"]) == (status, allowed)

    reply = api.post(f"/api/orders/{order_id}/cancel", headers=headers)
    if not allowed:
        assert error_code(reply) == "CANNOT_CANCEL"
        return
    assert (reply.json()["status"], reply.json()["minutes_left"]) == ("CANCELLED", 0)
    again = api.post(f"/api/orders/{order_id}/cancel", headers=headers)
    assert error_code(again) == "CANNOT_CANCEL"


def test_allergy_from_chat_is_kept_after_the_order(api: TestClient) -> None:
    headers = login(api)
    change(api, headers, "D2114", exclude_allergens=["peanut"])
    confirmation_id = preview(api, headers).json()["confirmation_id"]
    assert place(api, headers, confirmation_id).status_code == 201

    assert view(api, headers)["extra_allergens"] == ["peanut"]
    peanut = find_dish("Bengaluru", allergens=["peanut"])["id"]
    assert error_code(change(api, headers, peanut)) == "ALLERGEN_BLOCKED"


def test_new_allergy_after_the_preview_cancels_it(api: TestClient) -> None:
    headers, confirmation_id = ready(api)
    peanut = find_dish("Bengaluru", allergens=["peanut"])["id"]
    change(api, headers, peanut, exclude_allergens=["peanut"])  # refused
    assert error_code(place(api, headers, confirmation_id)) == "CART_CHANGED"


def test_list_of_orders(api: TestClient) -> None:
    headers = login(api)
    assert api.get("/api/orders", headers=headers).json() == []
    placed = []
    for quantity in (1, 2):
        change(api, headers, "D2114", quantity=quantity)
        confirmation_id = preview(api, headers).json()["confirmation_id"]
        placed.append(place(api, headers, confirmation_id).json())

    orders = api.get("/api/orders", headers=headers).json()
    assert [order["id"] for order in orders] == [placed[1]["id"], placed[0]["id"]]
    assert [order["total"] for order in orders] == [PRICE * 2, PRICE]
    assert orders[0]["status"] == "PLACED"
    assert orders[0]["city"] == "Bengaluru"
    assert [[(i["dish_id"], i["quantity"]) for i in order["items"]] for order in orders] == [
        [("D2114", 2)],
        [("D2114", 1)],
    ]
    # The countdown and the minutes always agree.
    assert math.ceil(orders[0]["seconds_left"] / 60) == orders[0]["minutes_left"] > 0
    assert orders[0]["clock_speed"] > 0
    assert api.get("/api/orders", headers=login(api)).json() == []  # another user


def test_orders_are_private_and_need_a_token(api: TestClient) -> None:
    headers, confirmation_id = ready(api)
    order_id = place(api, headers, confirmation_id).json()["id"]
    other_user = login(api)
    for order in (order_id, uuid.uuid4()):
        tracked = api.get(f"/api/orders/{order}", headers=other_user)
        cancelled = api.post(f"/api/orders/{order}/cancel", headers=other_user)
        assert error_code(tracked) == error_code(cancelled) == "ORDER_NOT_FOUND"
    assert api.get("/api/orders/not-an-id", headers=headers).status_code == 422

    assert api.get("/api/orders").status_code == 401
    assert api.post("/api/orders/preview").status_code == 401
    assert api.post("/api/orders", json={"confirmation_id": "x"}).status_code == 401
    assert api.get(f"/api/orders/{order_id}").status_code == 401
    assert api.post(f"/api/orders/{order_id}/cancel").status_code == 401


def test_old_orders_keep_their_price(api: TestClient, database: Engine) -> None:
    headers, confirmation_id = ready(api)
    order_id = place(api, headers, confirmation_id).json()["id"]
    run_sql(database, "UPDATE dishes SET price = 999 WHERE id = 'D2114'")
    try:
        order = api.get(f"/api/orders/{order_id}", headers=headers).json()
        assert (order["total"], order["items"][0]["unit_price"]) == (PRICE, PRICE)
    finally:
        run_sql(database, f"UPDATE dishes SET price = {PRICE} WHERE id = 'D2114'")
