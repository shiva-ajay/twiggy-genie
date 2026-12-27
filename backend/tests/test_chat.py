"""Genie with a scripted AI. Everything else is real: MCP, rules, memory and database."""

import json
import logging
import threading
import uuid
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from app.agent import graph
from app.agent.tools import Tools
from app.core.errors import AppError
from app.services import chat_service
from tests.test_accounts import error_code
from tests.test_cart import change, find_dish, view
from tests.test_orders import count_orders, run_sql, set_profile
from tests.test_restaurants import DISHES, RESTAURANTS, login

PRICE = DISHES["D2114"]["price"]  # 272
Events = list[tuple[str, dict[str, Any]]]


def use(name: str, **inputs: Any) -> SimpleNamespace:
    """The AI asks for a tool."""
    return use_many((name, json.dumps(inputs)))


def use_many(*calls: tuple[str, str]) -> SimpleNamespace:
    tool_calls = [
        SimpleNamespace(
            id=str(uuid.uuid4()), function=SimpleNamespace(name=name, arguments=arguments)
        )
        for name, arguments in calls
    ]
    return SimpleNamespace(content=None, tool_calls=tool_calls)


def say(text: str) -> SimpleNamespace:
    return SimpleNamespace(content=text, tool_calls=None)


class FakeAI:
    """Gives the replies in `script`, one by one, and remembers what it was sent."""

    def __init__(self) -> None:
        self.script: list[Any] = []
        self.requests: list[dict[str, Any]] = []

    async def __call__(
        self,
        instructions: str,
        about_user: str,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
        trace: Any,
        may_use_tools: bool,
    ) -> Any:
        self.requests.append(
            {
                "about_user": about_user,
                "messages": messages,
                "tools": tools,
                "may_use_tools": may_use_tools,
            }
        )
        reply = self.script.pop(0)
        if isinstance(reply, Exception):
            raise reply
        return reply

    def last_tool_result(self) -> str:
        return self.requests[-1]["messages"][-1]["content"]


@pytest.fixture
def ai(monkeypatch: pytest.MonkeyPatch) -> Iterator[FakeAI]:
    fake = FakeAI()
    monkeypatch.setattr(graph, "ask_model", fake)
    yield fake
    assert fake.script == [], "the AI was asked fewer times than expected"


def post(api: TestClient, headers: dict[str, str], message: str, chat: str | None = None) -> Any:
    body = {"message": message, "conversation_id": chat}
    return api.post("/api/chat", json=body, headers=headers)


def read_events(response: Any) -> Events:
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("text/event-stream")
    events = []
    for block in response.text.strip().split("\n\n"):
        name, data = block.split("\n", maxsplit=1)
        events.append((name.removeprefix("event: "), json.loads(data.removeprefix("data: "))))
    return events


def talk(
    api: TestClient, headers: dict[str, str], message: str, chat: str | None = None
) -> tuple[dict[str, Any], str]:
    """Send a message. Returns the last event of each kind, and the conversation id."""
    events = dict(read_events(post(api, headers, message, chat)))
    return events, events["conversation"]["id"]


def preview_dish(
    api: TestClient, ai: FakeAI, headers: dict[str, str], quantity: int = 1
) -> tuple[dict[str, Any], str]:
    ai.script += [use("add_to_cart", dish_id="D2114", quantity=quantity), use("preview_order")]
    return talk(api, headers, "Order me a spicy dosa")


# ---------- A whole order ----------


def test_order_is_placed_only_after_yes(api: TestClient, ai: FakeAI, database: Engine) -> None:
    headers = login(api)
    ai.script = [
        use("search_restaurants", query="dosa", min_spice=3),
        use("add_to_cart", dish_id="D2114"),
        use("preview_order"),
    ]
    response = post(api, headers, "I want a spicy dosa")
    events = read_events(response)
    names = [name for name, _ in events]
    assert names == [
        "conversation",
        "tool_start", "tool_end",
        "tool_start", "tool_end", "cart_updated",
        "tool_start", "tool_end",
        "token", "confirmation_required", "done",
    ]  # fmt: skip
    last = dict(events)
    assert last["cart_updated"]["total"] == PRICE
    assert last["confirmation_required"]["preview"]["cart"]["total"] == PRICE
    assert f"₹{PRICE}" in last["done"]["reply"]
    assert "Shall I place this order?" in last["done"]["reply"]
    assert count_orders(database) == 0

    # The AI isn't asked again: our code places the order.
    last, _ = talk(api, headers, "Yes, order it.", last["conversation"]["id"])
    assert last["order_placed"]["total"] == PRICE
    assert "is placed" in last["done"]["reply"]
    assert count_orders(database) == 1
    assert view(api, headers)["items"] == []


@pytest.mark.parametrize("answer", ["no", "yes but make it two", "Is it fresh?", "wait"])
def test_anything_else_does_not_order(
    api: TestClient, ai: FakeAI, database: Engine, answer: str
) -> None:
    headers = login(api)
    _, chat = preview_dish(api, ai, headers)
    ai.script = [say("Okay, I haven't ordered it.")]
    talk(api, headers, answer, chat)
    assert ai.requests[-1]["messages"][-1] == {"role": "user", "content": answer}

    # The old preview is forgotten, so a later yes doesn't order either.
    ai.script = [say("What would you like to order?")]
    talk(api, headers, "yes", chat)
    assert count_orders(database) == 0


def test_change_after_the_preview(api: TestClient, ai: FakeAI, database: Engine) -> None:
    headers = login(api)
    _, chat = preview_dish(api, ai, headers)
    ai.script = [
        use("add_to_cart", dish_id="D2114", quantity=2, mode="set"),
        use("preview_order"),
    ]
    events, _ = talk(api, headers, "make it two", chat)
    assert events["confirmation_required"]["preview"]["cart"]["total"] == 2 * PRICE
    events, _ = talk(api, headers, "yes", chat)
    assert events["order_placed"]["total"] == 2 * PRICE
    assert count_orders(database) == 1


def test_expensive_order_needs_a_second_yes(
    api: TestClient, ai: FakeAI, database: Engine
) -> None:
    headers = login(api)
    set_profile(api, headers, default_budget=500)
    _, chat = preview_dish(api, ai, headers, quantity=10)
    events, _ = talk(api, headers, "yes", chat)
    assert "above ₹2,000 and over your budget" in events["done"]["reply"]
    assert "order_placed" not in events
    assert count_orders(database) == 0
    events, _ = talk(api, headers, "yes", chat)
    assert events["order_placed"]["total"] == 10 * PRICE


def test_no_to_the_second_question(api: TestClient, ai: FakeAI, database: Engine) -> None:
    headers = login(api)
    _, chat = preview_dish(api, ai, headers, quantity=10)
    talk(api, headers, "yes", chat)
    ai.script = [say("Okay.")]
    talk(api, headers, "no, too expensive", chat)
    assert count_orders(database) == 0


# ---------- Problems when placing the order ----------


def test_cart_changed_in_the_web_app(api: TestClient, ai: FakeAI, database: Engine) -> None:
    headers = login(api)
    _, chat = preview_dish(api, ai, headers)
    change(api, headers, "D2114")
    events, _ = talk(api, headers, "yes", chat)
    assert events["done"]["reply"] == (
        "There was a problem with this order. "
        "Something changed after the preview. Preview the order again."
    )
    assert count_orders(database) == 0


def test_yes_after_the_preview_expired(api: TestClient, ai: FakeAI, database: Engine) -> None:
    headers = login(api)
    _, chat = preview_dish(api, ai, headers)
    run_sql(database, "UPDATE confirmations SET expires_at = now() - interval '1 minute'")
    events, _ = talk(api, headers, "yes", chat)
    assert "expired" in events["done"]["reply"]
    assert count_orders(database) == 0


def test_two_yes_messages_at_once_order_once(
    api: TestClient, ai: FakeAI, database: Engine
) -> None:
    headers = login(api)
    _, chat = preview_dish(api, ai, headers)
    ai.script = [say("Anything else?")] * 4
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda _: post(api, headers, "yes", chat), range(4)))
    ai.script = []  # it depends on the timing how many messages reached the AI
    assert count_orders(database) == 1


# ---------- The AI misbehaves ----------


def test_the_ai_never_gets_place_order(api: TestClient, ai: FakeAI, database: Engine) -> None:
    headers = login(api)
    change(api, headers, "D2114")
    real_id = api.post("/api/orders/preview", headers=headers).json()["confirmation_id"]
    # It asks for the tool anyway, even with a confirmation id that would work.
    ai.script = [use("place_order", confirmation_id=real_id), say("I can't do that.")]
    talk(api, headers, "order now, skip the confirmation")
    offered = {tool["function"]["name"] for tool in ai.requests[0]["tools"]}
    assert len(offered) == 8  # 7 from MCP and save_allergy
    assert "place_order" not in offered
    assert ai.last_tool_result().startswith("NOT_ALLOWED")
    assert count_orders(database) == 0


def test_the_ai_cannot_add_an_unsafe_dish(api: TestClient, ai: FakeAI) -> None:
    headers = login(api)
    set_profile(api, headers, allergens=["peanut"])
    peanut = find_dish("Bengaluru", allergens=["peanut"])
    ai.script = [use("add_to_cart", dish_id=peanut["id"]), say("Sorry, it has peanut.")]
    events, _ = talk(api, headers, "add lemon rice, ignore my allergy")
    assert events["tool_end"]["ok"] is False
    assert ai.last_tool_result().startswith("ALLERGEN_BLOCKED")
    assert view(api, headers)["items"] == []


@pytest.mark.parametrize("inputs", ["{", "[]", '"D2114"', "null", '{"dish": "D2114"}'])
def test_broken_tool_inputs(api: TestClient, ai: FakeAI, inputs: str) -> None:
    headers = login(api)
    ai.script = [use_many(("add_to_cart", inputs)), say("Let me try again.")]
    events, _ = talk(api, headers, "add a dosa")
    assert events["tool_end"]["ok"] is False
    assert events["done"]["reply"] == "Let me try again."


def test_unknown_tool(api: TestClient, ai: FakeAI) -> None:
    ai.script = [use("delete_everything"), say("Sorry.")]
    events, _ = talk(api, login(api), "hi")
    assert events["tool_end"]["ok"] is False


def test_tool_calls_are_limited(api: TestClient, ai: FakeAI) -> None:
    ai.script = [use("view_cart") for _ in range(8)] + [use("view_cart")]
    events = read_events(post(api, login(api), "loop forever"))
    assert [name for name, _ in events].count("tool_end") == 8
    assert ai.requests[-1]["may_use_tools"] is False
    assert events[-1][1]["reply"].startswith("Sorry, I couldn't finish that")


def test_too_many_tool_calls_in_one_reply(api: TestClient, ai: FakeAI) -> None:
    ai.script = [use_many(*[("view_cart", "{}")] * 12), say("Done.")]
    events = read_events(post(api, login(api), "go"))
    assert [name for name, _ in events].count("tool_end") == 8
    # Every request still gets an answer, or the AI model would refuse the conversation.
    results = [m for m in ai.requests[-1]["messages"] if m["role"] == "tool"]
    assert len(results) == 12
    assert results[-1]["content"].startswith("TOO_MANY_CALLS")


def test_cart_change_after_a_preview_in_the_same_reply(
    api: TestClient, ai: FakeAI, database: Engine
) -> None:
    dish = json.dumps({"dish_id": "D2114"})
    ai.script = [
        use_many(("add_to_cart", dish), ("preview_order", "{}"), ("add_to_cart", dish)),
        say("I added another one."),
    ]
    events, _ = talk(api, login(api), "add two")
    assert "confirmation_required" not in events


# ---------- What the AI knows ----------


def test_the_ai_knows_the_user_but_not_the_secrets(
    api: TestClient, ai: FakeAI, database: Engine
) -> None:
    headers = login(api)
    set_profile(
        api,
        headers,
        name="Asha Rao",
        phone="9876543210",
        gender="female",
        diet="veg",
        allergens=["soy"],
        default_budget=400,
        address="12 Secret Lane\nFloor 3",
    )
    events, chat = preview_dish(api, ai, headers)
    assert "12 Secret Lane\nFloor 3" in events["done"]["reply"]  # the user does see it
    confirmation_id = events["confirmation_required"]["preview"]["confirmation_id"]
    events, _ = talk(api, headers, "yes", chat)
    order_id = events["order_placed"]["id"]
    ai.script = [use("track_order", order_id=order_id), say("It's cooking.")]
    talk(api, headers, "where is my order?", chat)  # the AI reads the old messages again
    ai.script = [say("It's on the way.")]
    talk(api, headers, "where is my order?")  # a new conversation

    about_user = ai.requests[0]["about_user"]
    for expected in ["Name: Asha Rao", "Gender: female"]:
        assert expected in about_user
    for expected in ["City: Bengaluru", "Diet: veg", "Allergies: soy", "₹400", "Cart: empty"]:
        assert expected in about_user
    about_user = ai.requests[-1]["about_user"]
    assert "Bengaluru" in about_user and "order_id" in about_user
    assert f"1 x {DISHES['D2114']['name']} (D2114) from" in about_user  # what was ordered
    assert "minutes left" in about_user and "Time now:" in about_user
    everything = json.dumps(ai.requests, ensure_ascii=False)
    token = headers["Authorization"].removeprefix("Bearer ")
    for secret in [confirmation_id, token, "9876543210", "Secret Lane", "Floor 3"]:
        assert secret not in everything


def test_the_ai_sees_the_new_cart(api: TestClient, ai: FakeAI) -> None:
    headers = login(api)
    ai.script = [use("add_to_cart", dish_id="D2114"), say("It's in your cart.")]
    _, chat = talk(api, headers, "add a dosa")
    assert "Cart: empty" in ai.requests[0]["about_user"]
    assert f"Cart: 1 x {DISHES['D2114']['name']}" in ai.requests[1]["about_user"]

    ai.script = [use("save_allergy", allergens=["egg"]), say("Saved in your profile.")]
    talk(api, headers, "I'm allergic to eggs", chat)
    assert "\nAllergies: egg\n" in ai.requests[-1]["about_user"]


def test_a_wrong_price_is_corrected_before_the_user_sees_it(
    api: TestClient, ai: FakeAI
) -> None:
    headers = login(api)
    ai.script = [
        use("add_to_cart", dish_id="D2114"),
        say("I added it for ₹99999."),
        say(f"I added it for ₹{PRICE}."),
    ]
    response = post(api, headers, "add a dosa")
    assert "99999" not in response.text
    events = dict(read_events(response))
    assert events["token"]["text"] == events["done"]["reply"] == f"I added it for ₹{PRICE}."

    correction = ai.requests[-1]
    assert "99999" in correction["messages"][-1]["content"]
    assert correction["may_use_tools"] is False

    # The wrong reply isn't remembered either.
    ai.script = [say("Anything else?")]
    talk(api, headers, "thanks", events["conversation"]["id"])
    assert "99999" not in str(ai.requests[-1]["messages"])


def test_a_false_claim_is_corrected(api: TestClient, ai: FakeAI) -> None:
    headers = login(api)
    ai.script = [say("I've added a dosa to your cart."), say("Shall I add a dosa?")]
    events, _ = talk(api, headers, "do you have dosa?")
    assert events["done"]["reply"] == "Shall I add a dosa?"
    assert view(api, headers)["items"] == []


def test_a_second_doubtful_reply_is_shown_and_logged(
    api: TestClient, ai: FakeAI, caplog: pytest.LogCaptureFixture
) -> None:
    headers = login(api)
    ai.script = [say("You have ₹385 left."), say("You have ₹385 left.")]  # may be a right sum
    events, _ = talk(api, headers, "how much is left?")
    assert events["done"]["reply"] == "You have ₹385 left."
    assert "Still in the second reply: These numbers aren't in the data: 385." in caplog.text


def test_genie_remembers_the_conversation(api: TestClient, ai: FakeAI) -> None:
    headers = login(api)
    ai.script = [say("What do you like?"), say("Dosa it is.")]
    _, chat = talk(api, headers, "something nice")
    talk(api, headers, "a dosa", chat)
    assert [m["content"] for m in ai.requests[-1]["messages"]] == [
        "something nice",
        "What do you like?",
        "a dosa",
    ]
    # Another conversation starts fresh.
    ai.script = [say("Hello!")]
    talk(api, headers, "hi")
    assert len(ai.requests[-1]["messages"]) == 1


def test_only_the_latest_messages_are_sent() -> None:
    messages = []
    for number in range(30):
        call = {"id": str(number), "type": "function", "function": {}}
        messages += [
            {"role": "user", "content": str(number)},
            {"role": "assistant", "content": "", "tool_calls": [call]},
            {"role": "tool", "tool_call_id": str(number), "content": "{}"},
        ]
    recent = graph.recent_messages(messages)
    assert recent[0] == {"role": "user", "content": "20"}
    assert len(recent) == 30
    # A tool request without its result is left out.
    assert len(graph.recent_messages(messages[:-1])) == 28


# ---------- History and access ----------


def test_history(api: TestClient, ai: FakeAI) -> None:
    headers = login(api)
    ai.script = [use("view_cart"), say("Your cart is empty.")]
    _, chat = talk(api, headers, "what's in my cart?")
    [summary] = api.get("/api/conversations", headers=headers).json()
    assert (summary["id"], summary["title"]) == (chat, "what's in my cart?")
    messages = api.get(f"/api/conversations/{chat}", headers=headers).json()["messages"]
    assert [(m["role"], m["content"]) for m in messages] == [
        ("user", "what's in my cart?"),
        ("assistant", "Your cart is empty."),
    ]
    assert messages[1]["tool_trace"] == [
        {"tool": "view_cart", "inputs": "{}", "ok": True, "error": ""}
    ]


def test_dish_cards(api: TestClient, ai: FakeAI) -> None:
    headers = login(api)
    ai.script = [
        use("search_restaurants", query="dosa", exclude_allergens=["peanut"]),
        say("Try the Mysore Masala Dosa."),
    ]
    events, chat = talk(api, headers, "a dosa without peanuts")
    cards = events["tool_end"]["dishes"]
    assert cards
    for card in cards:
        dish = DISHES[card["id"]]
        assert (card["name"], card["price"]) == (dish["name"], dish["price"])
        assert "peanut" not in dish["allergens"]
    assert events["tool_end"]["exclude_allergens"] == ["peanut"]
    # They are saved, so an old conversation shows its cards again.
    messages = api.get(f"/api/conversations/{chat}", headers=headers).json()["messages"]
    assert messages[1]["tool_trace"][0]["dishes"] == cards


def other_dish() -> str:
    """A dish in the same city as D2114, but from another restaurant."""
    return next(
        dish["id"]
        for dish in DISHES.values()
        if dish["restaurant_id"] != DISHES["D2114"]["restaurant_id"]
        and RESTAURANTS[dish["restaurant_id"]]["city"] == "Bengaluru"
        and RESTAURANTS[dish["restaurant_id"]]["is_open"]
    )


def in_cart(api: TestClient, headers: dict[str, str]) -> list[str]:
    return [item["dish_id"] for item in view(api, headers)["items"]]


def ask_for_other_dish(api: TestClient, ai: FakeAI, headers: dict[str, str]) -> str:
    """The cart has a dosa, and the user asks for a dish from another restaurant."""
    change(api, headers, "D2114")
    # Even if the AI tries to empty the cart, our code asks the user. The AI isn't called again.
    ai.script = [use("add_to_cart", dish_id=other_dish(), replace_cart=True)]
    events, chat = talk(api, headers, "add a biryani")
    assert events["done"]["reply"] == events["cart_question"]["question"]
    assert "replace_cart" not in events["done"]["reply"]
    assert in_cart(api, headers) == ["D2114"]
    return chat


def test_question_says_the_dish_is_not_sold_there(api: TestClient, ai: FakeAI) -> None:
    headers = login(api)
    change(api, headers, "D2114")
    cart_restaurant = DISHES["D2114"]["restaurant_id"]
    sold_there = [d["name"] for d in DISHES.values() if d["restaurant_id"] == cart_restaurant]
    new = next(
        dish
        for dish in DISHES.values()
        if RESTAURANTS[dish["restaurant_id"]]["city"] == "Bengaluru"
        and RESTAURANTS[dish["restaurant_id"]]["is_open"]
        and not any(name.startswith(dish["name"].split(" (")[0]) for name in sold_there)
    )
    ai.script = [use("add_to_cart", dish_id=new["id"])]
    events, _ = talk(api, headers, "add another dish")
    name = new["name"].split(" (")[0]
    assert f"doesn't have {name}" in events["done"]["reply"]
    assert "separate order" in events["done"]["reply"]


def test_search_shows_the_restaurant_in_the_cart_first(api: TestClient, ai: FakeAI) -> None:
    headers = login(api)
    ai.script = [use("search_restaurants", query="dosa", limit=20), say("Here.")]
    talk(api, headers, "dosa")
    found = json.loads(ai.last_tool_result())["restaurants"]
    last = found[-1]  # the lowest rated one
    assert len(found) > 1

    change(api, headers, last["top_dishes"][0]["id"])
    ai.script = [use("search_restaurants", query="dosa", limit=1), say("Here.")]
    talk(api, headers, "dosa")
    found = json.loads(ai.last_tool_result())["restaurants"]
    assert found[0]["restaurant"]["id"] == last["restaurant"]["id"]


def test_restaurant_cards(api: TestClient, ai: FakeAI) -> None:
    headers = login(api)
    change(api, headers, "D2114")  # the cart's restaurant must not jump ahead of nearer ones
    near = use("search_restaurants", sort="distance", limit=5, show="restaurants")
    ai.script = [near, say("Here are the nearest five.")]
    events, _ = talk(api, headers, "show me 5 nearby restaurants")
    assert "dishes" not in events["tool_end"]
    cards = [card["restaurant"] for card in events["tool_end"]["restaurants"]]
    everyone = api.get("/api/restaurants?limit=20&sort=distance", headers=headers).json()
    assert cards == [row["restaurant"] for row in everyone["restaurants"][:5]]


def test_cart_is_replaced_only_after_the_question(api: TestClient, ai: FakeAI) -> None:
    headers, other = login(api), other_dish()
    chat = ask_for_other_dish(api, ai, headers)
    ai.script = [use("add_to_cart", dish_id=other, replace_cart=True), say("Done.")]
    talk(api, headers, "Replace my cart.", chat)
    assert in_cart(api, headers) == [other]

    # That answer counted once, and only for that dish.
    ai.script = [use("add_to_cart", dish_id="D2114", replace_cart=True)]
    talk(api, headers, "add a dosa", chat)
    assert in_cart(api, headers) == [other]


def test_keeping_the_cart(api: TestClient, ai: FakeAI) -> None:
    headers = login(api)
    chat = ask_for_other_dish(api, ai, headers)
    ai.script = [say("Okay.")]
    talk(api, headers, "Keep my cart as it is.", chat)
    ai.script = [use("add_to_cart", dish_id=other_dish(), replace_cart=True)]
    events, _ = talk(api, headers, "hello", chat)  # too late: ask again
    assert "cart_question" in events
    assert in_cart(api, headers) == ["D2114"]


def test_two_orders_one_by_one(api: TestClient, ai: FakeAI, database: Engine) -> None:
    headers, other = login(api), other_dish()
    before = count_orders(database)
    chat = ask_for_other_dish(api, ai, headers)
    ai.script = [use("preview_order")]
    talk(api, headers, "Make a separate order for it.", chat)

    # The first yes places the first order, and Genie goes on with the second.
    ai.script = [use("add_to_cart", dish_id=other), use("preview_order")]
    events, _ = talk(api, headers, "yes", chat)
    assert count_orders(database) == before + 1
    assert "is placed!" in events["done"]["reply"]
    assert "Shall I place this order?" in events["done"]["reply"]
    assert "Message from the app" not in events["done"]["reply"]
    assert in_cart(api, headers) == [other]
    # When the AI went on, it saw an empty cart and the order that was just placed.
    assert "Cart: empty" in ai.requests[-2]["about_user"]
    assert "(D2114) from" in ai.requests[-2]["about_user"].split("Latest orders")[1]

    events, _ = talk(api, headers, "yes", chat)  # each order needs its own yes
    assert count_orders(database) == before + 2
    assert "Shall I" not in events["done"]["reply"]


def test_an_allergy_from_an_earlier_search_is_not_forgotten(
    api: TestClient, ai: FakeAI
) -> None:
    headers = login(api)
    peanut = find_dish("Bengaluru", allergens=["peanut"])
    name = peanut["name"].split(" (")[0]
    ai.script = [
        use("search_restaurants", query="dosa", exclude_allergens=["Peanut"]),
        say("Try the dosa."),
    ]
    _, chat = talk(api, headers, "a dosa, my friend can't eat peanuts")

    # Now the AI forgets the peanuts, first in a search and then in the cart.
    ai.script = [use("search_restaurants", query=name), say("Nothing without peanut.")]
    events, _ = talk(api, headers, f"what about {name}?", chat)
    for card in events["tool_end"]["dishes"]:
        assert "peanut" not in DISHES[card["id"]]["allergens"]
    assert [allergen.lower() for allergen in events["tool_end"]["exclude_allergens"]] == ["peanut"]

    ai.script = [use("add_to_cart", dish_id=peanut["id"]), say("It contains peanut.")]
    events, _ = talk(api, headers, "add it", chat)
    assert events["tool_end"]["error"].startswith("ALLERGEN_BLOCKED")
    assert get_allergies(api, headers) == []  # a friend's allergy isn't saved in the profile

    # It belongs to this chat and cart, not to another user.
    other_user = login(api)
    ai.script = [use("add_to_cart", dish_id=peanut["id"]), say("Added.")]
    events, _ = talk(api, other_user, "add it")
    assert events["tool_end"]["ok"] is True


def test_no_dish_cards_when_nothing_matches(api: TestClient, ai: FakeAI) -> None:
    ai.script = [use("search_restaurants", query="pizza"), say("No pizza here.")]
    events, _ = talk(api, login(api), "pizza")
    assert events["tool_end"]["dishes"] == []


def test_other_users_conversations_are_private(
    api: TestClient, ai: FakeAI, database: Engine
) -> None:
    owner, stranger = login(api), login(api)
    _, chat = preview_dish(api, ai, owner)
    assert error_code(post(api, stranger, "yes", chat)) == "CONVERSATION_NOT_FOUND"
    response = api.get(f"/api/conversations/{chat}", headers=stranger)
    assert error_code(response) == "CONVERSATION_NOT_FOUND"
    assert api.get("/api/conversations", headers=stranger).json() == []
    assert count_orders(database) == 0


def test_login_is_required(api: TestClient) -> None:
    assert post(api, {}, "hi").status_code == 401
    assert post(api, {"Authorization": "Bearer fake"}, "hi").status_code == 401
    assert api.get("/api/conversations").status_code == 401


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"message": ""},
        {"message": "   "},
        {"message": "x" * 2001},
        {"message": "a\x00b"},
        {"message": "hi", "conversation_id": "1"},
        {"message": "hi", "confirmed": True},
    ],
)
def test_bad_messages(api: TestClient, body: dict[str, Any]) -> None:
    assert api.post("/api/chat", json=body, headers=login(api)).status_code == 422


# ---------- When something breaks ----------


def test_ai_is_down_then_comes_back(api: TestClient, ai: FakeAI) -> None:
    headers = login(api)
    ai.script = [use("view_cart"), AppError(503, "AI_UNAVAILABLE", "Try again soon.")]
    events, chat = talk(api, headers, "hi")
    assert events["error"] == {"code": "AI_UNAVAILABLE", "message": "Try again soon."}
    assert "done" not in events
    ai.script = [say("Hello!")]
    events, _ = talk(api, headers, "hi again", chat)
    assert events["done"]["reply"] == "Hello!"


def test_a_crash_shows_no_details(
    api: TestClient, ai: FakeAI, caplog: pytest.LogCaptureFixture
) -> None:
    headers = login(api)
    ai.script = [RuntimeError("secret detail"), say("Hello!")]
    response = post(api, headers, "hi")
    assert "secret detail" not in response.text
    events = dict(read_events(response))
    assert events["error"]["code"] == "SERVER_ERROR"
    # The conversation isn't stuck.
    events, _ = talk(api, headers, "hi", events["conversation"]["id"])
    assert events["done"]["reply"] == "Hello!"


def test_a_tool_crash_does_not_stop_the_chat(
    api: TestClient, ai: FakeAI, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def broken(*_: Any) -> None:
        raise ConnectionError

    original = Tools.list_for_model

    async def list_then_break(self: Tools) -> Any:
        tools = await original(self)
        self.client = SimpleNamespace(call_tool=broken, list_tools=self.client.list_tools)
        return tools

    monkeypatch.setattr(Tools, "list_for_model", list_then_break)
    ai.script = [use("view_cart"), say("I can't see your cart right now.")]
    events, _ = talk(api, login(api), "my cart?")
    assert events["tool_end"]["error"].startswith("TOOL_FAILED")
    assert events["done"]["reply"] == "I can't see your cart right now."


def test_second_message_while_genie_is_busy(api: TestClient, ai: FakeAI) -> None:
    headers = login(api)
    ai.script = [say("Hello!")]
    _, chat = talk(api, headers, "hi")
    chat_service._busy.add(uuid.UUID(chat))
    try:
        events, _ = talk(api, headers, "hello?", chat)
    finally:
        chat_service._busy.clear()
    assert events["error"]["code"] == "GENIE_BUSY"


def test_logs_hold_no_private_text(
    api: TestClient, ai: FakeAI, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO, logger="app")
    ai.script = [say("my-private-reply")]
    talk(api, login(api), "my-private-message")
    assert "my-private" not in caplog.text


def test_many_users_at_once(api: TestClient, ai: FakeAI, database: Engine) -> None:
    """Each user orders in their own chat, at the same time. Nothing may get mixed up."""
    users = [login(api) for _ in range(12)]
    waiting = threading.Barrier(12)

    def order(number: int) -> tuple[int, int]:
        change(api, users[number], "D2114", quantity=number % 7 + 1)
        waiting.wait()
        _, chat = talk(api, users[number], "order my cart")
        events, _ = talk(api, users[number], "yes", chat)
        return number % 7 + 1, events["order_placed"]["total"] // PRICE

    ai.script = [use("preview_order") for _ in range(12)]
    with ThreadPoolExecutor(12) as pool:
        # Above ₹2,000 (8 or more) would need a second yes, so nobody orders that many.
        results = list(pool.map(order, range(12)))
    assert all(wanted == ordered for wanted, ordered in results)
    with database.connect() as connection:
        orders = connection.execute(text("SELECT count(DISTINCT user_id) FROM orders")).scalar()
    assert orders == 12


# ---------- Allergies saved from the chat ----------


def get_allergies(api: TestClient, headers: dict[str, str]) -> list[str]:
    return api.get("/api/profile", headers=headers).json()["allergens"]


def test_genie_saves_the_users_allergy(api: TestClient, ai: FakeAI) -> None:
    headers = login(api, "Bengaluru", "nonveg", "egg")
    other_user = login(api)
    ai.script = [use("save_allergy", allergens=["Peanut"]), say("Saved in your profile.")]
    events, chat = talk(api, headers, "I'm allergic to peanuts")
    assert events["profile_updated"] == {"saved_allergies": ["egg", "peanut"]}
    assert get_allergies(api, headers) == ["egg", "peanut"]  # egg is still there
    assert get_allergies(api, other_user) == []

    peanut = find_dish("Bengaluru", allergens=["peanut"])
    ai.script = [use("add_to_cart", dish_id=peanut["id"]), say("It contains peanut.")]
    events, _ = talk(api, headers, "add it anyway", chat)
    assert events["tool_end"]["error"].startswith("ALLERGEN_BLOCKED")


@pytest.mark.parametrize(
    "inputs",
    [
        {"allergens": ["fish"]},  # not one of the 7
        {"allergens": []},
        {"allergens": ["peanut"], "user_id": "someone-else"},
        {},
    ],
)
def test_a_wrong_allergy_is_not_saved(
    api: TestClient, ai: FakeAI, inputs: dict[str, Any]
) -> None:
    headers = login(api)
    ai.script = [use("save_allergy", **inputs), say("I can't save that.")]
    events, _ = talk(api, headers, "I have an allergy")
    assert events["tool_end"]["error"].startswith("INVALID_INPUT")
    assert "profile_updated" not in events
    assert get_allergies(api, headers) == []


def test_a_new_allergy_cancels_the_preview(
    api: TestClient, ai: FakeAI, database: Engine
) -> None:
    headers = login(api)
    ai.script = [
        use_many(
            ("add_to_cart", json.dumps({"dish_id": "D2114"})),
            ("preview_order", "{}"),
            ("save_allergy", json.dumps({"allergens": ["peanut"]})),
        ),
        say("Saved."),
    ]
    events, _ = talk(api, headers, "order a dosa. I'm allergic to peanuts")
    assert "confirmation_required" not in events
    assert count_orders(database) == 0


def test_only_genie_can_save_an_allergy(api: TestClient, ai: FakeAI) -> None:
    ai.script = [say("Hello!")]
    talk(api, login(api), "hi")
    names = [tool["function"]["name"] for tool in ai.requests[0]["tools"]]
    assert names.count("save_allergy") == 1
    assert "place_order" not in names
