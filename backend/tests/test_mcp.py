"""The MCP server, called over HTTP the same way an AI app calls it."""

import json
import logging
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine

from app.core.security import create_token
from app.schemas.cart import CartItemInput
from app.schemas.catalog import SearchFilters
from app.schemas.order import PlaceOrderInput
from tests.test_accounts import bearer
from tests.test_cart import find_dish, view
from tests.test_orders import count_orders, run_sql, set_profile
from tests.test_restaurants import DISHES, RESTAURANTS, login

PRICE = DISHES["D2114"]["price"]  # 272
TOOLS = {
    "search_restaurants": {
        "query",
        "cuisine",
        "veg_only",
        "max_price",
        "min_rating",
        "min_spice",
        "max_spice",
        "max_eta_minutes",
        "exclude_allergens",
        "sort",
        "limit",
        "show",
    },
    "get_menu": {"restaurant_id"},
    "add_to_cart": {"dish_id", "quantity", "mode", "replace_cart", "exclude_allergens"},
    "view_cart": set(),
    "preview_order": set(),
    "place_order": {"confirmation_id", "acknowledgements"},
    "track_order": {"order_id"},
    "cancel_order": {"order_id"},
}


def send(api: TestClient, headers: dict[str, str], method: str, **params: Any) -> Any:
    """Send one MCP message."""
    body = {"jsonrpc": "2.0", "id": 1, "method": method, "params": params}
    accept = {"Accept": "application/json, text/event-stream"}
    return api.post("/mcp", json=body, headers=headers | accept)


def call(api: TestClient, headers: dict[str, str], tool: str, **inputs: Any) -> dict[str, Any]:
    """Call a tool that should work, and return its result."""
    result = send(api, headers, "tools/call", name=tool, arguments=inputs).json()["result"]
    assert not result["isError"], result["content"]
    return result["structuredContent"]


def refused(api: TestClient, headers: dict[str, str], tool: str, **inputs: Any) -> str:
    """Call a tool that should be refused, and return the message the AI gets."""
    result = send(api, headers, "tools/call", name=tool, arguments=inputs).json()["result"]
    assert result["isError"], result
    return result["content"][0]["text"]


def list_tools(api: TestClient) -> dict[str, Any]:
    tools = send(api, login(api), "tools/list").json()["result"]["tools"]
    return {tool["name"]: tool for tool in tools}


# ---------- The list of tools ----------


def test_the_8_tools_have_typed_inputs_and_outputs(api: TestClient) -> None:
    tools = list_tools(api)
    assert set(tools) == set(TOOLS)
    for name, inputs in TOOLS.items():
        assert set(tools[name]["inputSchema"].get("properties", {})) == inputs
        assert tools[name]["inputSchema"]["additionalProperties"] is False
        assert tools[name]["outputSchema"]["properties"]
        assert tools[name]["description"]


@pytest.mark.parametrize(
    ("tool", "schema"),
    [
        ("search_restaurants", SearchFilters),
        ("add_to_cart", CartItemInput),
        ("place_order", PlaceOrderInput),
    ],
)
def test_mcp_and_rest_have_the_same_limits(api: TestClient, tool: str, schema: Any) -> None:
    def limits(fields: dict[str, Any]) -> dict[str, Any]:
        words = ("title", "description")
        return {
            name: {key: value for key, value in field.items() if key not in words}
            for name, field in fields.items()
        }

    mcp_fields = list_tools(api)[tool]["inputSchema"]["properties"]
    mcp_fields.pop("show", None)  # only for the chat's cards
    assert limits(mcp_fields) == limits(schema.model_json_schema()["properties"])


# ---------- Tokens ----------


def test_every_request_needs_a_valid_token(api: TestClient) -> None:
    expired = create_token(uuid.uuid4(), datetime.now(UTC) - timedelta(minutes=1))
    for headers in ({}, bearer("fake"), bearer(expired), {"Authorization": "Basic abc"}):
        for method in ("initialize", "tools/list", "tools/call"):
            assert send(api, headers, method).status_code == 401


def test_token_of_a_deleted_user_is_refused(api: TestClient, database: Engine) -> None:
    headers = login(api)
    run_sql(database, "DELETE FROM users")
    assert "NOT_AUTHENTICATED" in refused(api, headers, "view_cart")


def test_users_cannot_see_each_others_carts_or_orders(api: TestClient) -> None:
    first, second = login(api), login(api)
    call(api, first, "add_to_cart", dish_id="D2114")
    assert call(api, second, "view_cart")["items"] == []

    confirmation_id = call(api, first, "preview_order")["confirmation_id"]
    stolen = refused(api, second, "place_order", confirmation_id=confirmation_id)
    assert "CONFIRMATION_INVALID" in stolen

    order = call(api, first, "place_order", confirmation_id=confirmation_id)
    for tool in ("track_order", "cancel_order"):
        assert "ORDER_NOT_FOUND" in refused(api, second, tool, order_id=order["id"])


def test_simultaneous_users_stay_separate(api: TestClient) -> None:
    users = [(login(api), quantity) for quantity in range(1, 9)]

    def order(user: tuple[dict[str, str], int]) -> bool:
        headers, quantity = user
        call(api, headers, "add_to_cart", dish_id="D2114", quantity=quantity)
        return call(api, headers, "view_cart")["total"] == PRICE * quantity

    with ThreadPoolExecutor(8) as pool:
        assert all(pool.map(order, users))


# ---------- search_restaurants and get_menu ----------


def test_search_follows_the_filters(api: TestClient) -> None:
    filters = {
        "veg_only": True,
        "max_price": 300,
        "min_spice": 3,
        "max_eta_minutes": 30,
        "exclude_allergens": ["Peanut"],
    }
    found = call(api, login(api), "search_restaurants", **filters)
    dishes = [dish for place in found["restaurants"] for dish in place["top_dishes"]]
    assert "D2114" in [dish["id"] for dish in dishes]
    for dish in dishes:
        real = DISHES[dish["id"]]
        assert real["veg_type"] == "veg" and "peanut" not in real["allergens"]
        assert real["price"] <= 300 and real["spice_level"] >= 3
        assert dish["eta_minutes"] <= 30


def test_search_gives_the_same_answer_as_rest(api: TestClient) -> None:
    headers = login(api, "Pune", "veg", "dairy")
    rest = api.get("/api/restaurants", params={"cuisine": "chinese"}, headers=headers)
    assert call(api, headers, "search_restaurants", cuisine="chinese") == rest.json()


def test_menu_marks_unsafe_dishes(api: TestClient) -> None:
    headers = login(api, "Bengaluru", "veg", "peanut")
    for dish in call(api, headers, "get_menu", restaurant_id="r085")["dishes"]:
        real = DISHES[dish["id"]]
        safe = real["veg_type"] == "veg" and "peanut" not in real["allergens"]
        assert dish["can_add"] is safe
    assert "NOT_FOUND" in refused(api, headers, "get_menu", restaurant_id="R999")


def test_restaurant_descriptions_never_reach_the_ai(api: TestClient) -> None:
    """Some descriptions contain hidden instructions for an AI."""
    headers = login(api)
    for place in RESTAURANTS.values():
        menu = call(api, headers, "get_menu", restaurant_id=place["id"])
        assert "description" not in menu["restaurant"]
        assert place["description"] not in json.dumps(menu, ensure_ascii=False)


# ---------- add_to_cart and view_cart ----------


def test_cart_add_set_and_remove(api: TestClient) -> None:
    headers = login(api)
    assert call(api, headers, "add_to_cart", dish_id="D2114")["total"] == PRICE
    two = call(api, headers, "add_to_cart", dish_id="D2114", mode="set", quantity=2)
    assert two["total"] == PRICE * 2
    assert call(api, headers, "view_cart") == two == view(api, headers)  # same as REST
    empty = call(api, headers, "add_to_cart", dish_id="D2114", mode="set", quantity=0)
    assert empty["items"] == []


def test_unsafe_dishes_are_refused(api: TestClient) -> None:
    peanut = find_dish("Pune", allergens=["peanut"], veg_type="veg")["id"]
    meat = find_dish("Pune", veg_type="nonveg", allergens=[])["id"]
    headers = login(api, "Pune", "veg", "peanut")
    assert "ALLERGEN_BLOCKED" in refused(api, headers, "add_to_cart", dish_id=peanut)
    assert "DIET_BLOCKED" in refused(api, headers, "add_to_cart", dish_id=meat)
    assert call(api, headers, "view_cart")["items"] == []


def test_the_cart_remembers_an_allergy_from_the_chat(api: TestClient) -> None:
    peanut = find_dish("Bengaluru", restaurant_id="R085", allergens=["peanut"])["id"]
    headers = login(api)
    call(api, headers, "add_to_cart", dish_id="D2114", exclude_allergens=["peanut"])
    assert "ALLERGEN_BLOCKED" in refused(api, headers, "add_to_cart", dish_id=peanut)


def test_the_organisers_example_dish(api: TestClient) -> None:
    """Their tests use D0001 (Bengaluru), and the brief's example user is in Pune."""
    headers = login(api, "Pune", "veg", "peanut")
    menu = call(api, headers, "get_menu", restaurant_id="R001")
    assert any(dish["can_add"] for dish in menu["dishes"])
    cart = call(api, headers, "add_to_cart", dish_id="D0001")
    assert "doesn't deliver to Pune" in cart["problems"][0]
    assert "TOO_FAR_TO_DELIVER" in refused(api, headers, "preview_order")

    nearby = login(api, "Bengaluru", "veg", "peanut")
    assert call(api, nearby, "add_to_cart", dish_id="D0001")["problems"] == []
    confirmation_id = call(api, nearby, "preview_order")["confirmation_id"]
    order = call(api, nearby, "place_order", confirmation_id=confirmation_id)
    assert order["status"] == "PLACED"


def test_other_cart_rules(api: TestClient) -> None:
    headers = login(api)
    closed = next(p for p in RESTAURANTS.values() if not p["is_open"])
    dish = next(d for d in DISHES.values() if d["restaurant_id"] == closed["id"])
    there = login(api, closed["city"])
    assert "RESTAURANT_CLOSED" in refused(api, there, "add_to_cart", dish_id=dish["id"])

    assert "DISH_NOT_FOUND" in refused(api, headers, "add_to_cart", dish_id="D999999")

    call(api, headers, "add_to_cart", dish_id="D2114")
    other = next(
        dish["id"]
        for dish in DISHES.values()
        if dish["restaurant_id"] != "R085"
        and RESTAURANTS[dish["restaurant_id"]]["city"] == "Bengaluru"
        and RESTAURANTS[dish["restaurant_id"]]["is_open"]
    )
    assert "CART_RESTAURANT_CONFLICT" in refused(api, headers, "add_to_cart", dish_id=other)
    replaced = call(api, headers, "add_to_cart", dish_id=other, replace_cart=True)
    assert [item["dish_id"] for item in replaced["items"]] == [other]


# ---------- Orders ----------


def test_full_order(api: TestClient) -> None:
    headers = login(api)
    found = call(api, headers, "search_restaurants", query="mysore masala dosa")
    assert found["total_restaurants"] > 0
    call(api, headers, "add_to_cart", dish_id="D2114", quantity=2)

    shown = call(api, headers, "preview_order")
    assert shown["cart"]["total"] == PRICE * 2
    order = call(api, headers, "place_order", confirmation_id=shown["confirmation_id"])
    assert (order["status"], order["total"]) == ("PLACED", PRICE * 2)
    assert call(api, headers, "track_order", order_id=order["id"])["id"] == order["id"]
    assert call(api, headers, "cancel_order", order_id=order["id"])["status"] == "CANCELLED"
    assert "CANNOT_CANCEL" in refused(api, headers, "cancel_order", order_id=order["id"])


def test_no_order_without_a_valid_confirmation(api: TestClient, database: Engine) -> None:
    headers = login(api)
    assert "CART_EMPTY" in refused(api, headers, "preview_order")
    call(api, headers, "add_to_cart", dish_id="D2114")
    refused(api, headers, "place_order")
    for fake in ("yes", "confirmed", str(uuid.uuid4())):
        message = refused(api, headers, "place_order", confirmation_id=fake)
        assert "CONFIRMATION_INVALID" in message

    old = call(api, headers, "preview_order")["confirmation_id"]
    call(api, headers, "add_to_cart", dish_id="D2114")
    assert "CART_CHANGED" in refused(api, headers, "place_order", confirmation_id=old)

    late = call(api, headers, "preview_order")["confirmation_id"]
    run_sql(database, "UPDATE confirmations SET expires_at = now() - interval '1 second'")
    assert "CONFIRMATION_EXPIRED" in refused(
        api, headers, "place_order", confirmation_id=late
    )
    assert count_orders(database) == 0


def test_one_confirmation_places_one_order(api: TestClient, database: Engine) -> None:
    headers = login(api)
    call(api, headers, "add_to_cart", dish_id="D2114")
    confirmation_id = call(api, headers, "preview_order")["confirmation_id"]

    def place(_: int) -> bool:
        inputs = {"confirmation_id": confirmation_id}
        reply = send(api, headers, "tools/call", name="place_order", arguments=inputs)
        return not reply.json()["result"]["isError"]

    with ThreadPoolExecutor(6) as pool:
        assert sum(pool.map(place, range(6))) == 1
    assert count_orders(database) == 1


def test_costly_orders_need_extra_agreement(api: TestClient) -> None:
    headers = login(api)
    set_profile(api, headers, default_budget=500)
    call(api, headers, "add_to_cart", dish_id="D2114", quantity=8)  # Rs 2,176
    shown = call(api, headers, "preview_order")
    needed = shown["required_acknowledgements"]
    assert sorted(needed) == ["high_value", "over_budget"]

    order = {"confirmation_id": shown["confirmation_id"]}
    for agreed in ([], ["high_value"], ["over_budget"]):
        message = refused(api, headers, "place_order", **order, acknowledgements=agreed)
        assert "ACKNOWLEDGEMENT_REQUIRED" in message
    call(api, headers, "place_order", **order, acknowledgements=needed)


# ---------- Bad input, logs and the rest of the server ----------


@pytest.mark.parametrize(
    ("tool", "inputs"),
    [
        ("search_restaurants", {"exclude_alergens": ["peanut"]}),  # misspelt
        ("search_restaurants", {"exclude_allergens": ["peanuts and stuff"]}),
        ("search_restaurants", {"max_price": -1}),
        ("search_restaurants", {"limit": 1000}),
        ("get_menu", {"restaurant_id": "' OR 1=1 --"}),
        ("add_to_cart", {"dish_id": "D2114", "price": 1}),
        ("add_to_cart", {"dish_id": "D2114", "user_id": "someone else"}),
        ("add_to_cart", {"dish_id": "D2114", "quantity": 0}),
        ("add_to_cart", {"dish_id": "D2114", "quantity": 51}),
        ("preview_order", {"address": "Somewhere else"}),
        ("place_order", {"confirmation_id": "x", "confirmed": True}),
        ("track_order", {"order_id": "1"}),
        ("delete_everything", {}),
    ],
)
def test_bad_input_changes_nothing(
    api: TestClient, tool: str, inputs: dict[str, Any]
) -> None:
    headers = login(api)
    reply = send(api, headers, "tools/call", name=tool, arguments=inputs).json()
    assert "error" in reply or reply["result"]["isError"]
    assert "Traceback" not in json.dumps(reply)
    assert call(api, headers, "view_cart")["items"] == []


def test_logs_show_the_tool_but_no_token(
    api: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    headers = login(api, "Bengaluru", "nonveg", "peanut")
    peanut = find_dish("Bengaluru", allergens=["peanut"])["id"]
    refused(api, headers, "add_to_cart", dish_id=peanut)
    send(api, bearer("fake-token-123"), "tools/list")
    assert "MCP tool add_to_cart: user" in caplog.text
    assert "MCP tool add_to_cart refused: ALLERGEN_BLOCKED" in caplog.text
    assert "MCP token refused" in caplog.text
    assert headers["Authorization"].removeprefix("Bearer ") not in caplog.text
    assert "fake-token-123" not in caplog.text


def test_mcp_works_on_a_live_address(api: TestClient) -> None:
    headers = login(api) | {"Host": "api.example.com", "Origin": "https://example.com"}
    assert send(api, headers, "tools/list").status_code == 200
    assert api.get("/no-such-page").json()["error"]["code"] == "NOT_FOUND"
