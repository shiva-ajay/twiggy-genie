"""Wrong prices, wrong times and false claims in Genie's own words are found."""

import pytest

from app.agent.reply_check import (
    find_false_claims,
    find_unknown_numbers,
    list_tools_that_worked,
)

DATA = '{"name": "Masala Dosa", "price": 272, "eta_minutes": 19, "total": 1240}'


@pytest.mark.parametrize(
    ("reply", "unknown"),
    [
        ("Masala Dosa for ₹272, about 19 minutes.", []),
        ("The total is ₹1,240.", []),
        ("Masala Dosa for ₹227.", ["227"]),
        ("It arrives in 25 min.", ["25"]),
        ("₹1,240 with ₹272 less is ₹968.", []),  # simple sums of correct prices are fine
        ("₹272 and ₹1,240 make ₹1,512.", []),
        ("Two for ₹544, at ₹272 each.", []),
        ("Two for ₹545, at ₹272 each.", ["545"]),
        ("₹227 each, so ₹454 for two.", ["227", "454"]),  # a sum of a wrong price
        ("I found 3 dosas, rated 4.9.", []),  # only prices and times are checked
    ],
)
def test_unknown_numbers(reply: str, unknown: list[str]) -> None:
    assert find_unknown_numbers(reply, "", DATA) == unknown


def test_sums_of_the_last_reply_are_fine() -> None:
    last_reply = "A dosa is ₹272 and arrives in 19 min. A thali is ₹1,240 and takes 40 min."
    known = f"{DATA} 40"
    assert find_unknown_numbers("The dosa is ₹968 cheaper.", last_reply, known) == []
    assert find_unknown_numbers("It's 21 minutes faster.", last_reply, known) == []
    assert find_unknown_numbers("The dosa is ₹900 cheaper.", last_reply, known) == ["900"]


@pytest.mark.parametrize(
    "reply",
    [
        "I added it to your cart.",
        "I’ve added the dosa.",  # with a curly apostrophe
        "The dosa has been added to your cart.",
        "I've just removed it.",
        "I saved your peanut allergy.",
        "I have cancelled your order.",
        "I've placed your order.",
    ],
)
def test_false_claims_are_found(reply: str) -> None:
    assert find_false_claims(reply, set())


@pytest.mark.parametrize(
    "reply",
    [
        "Would you like me to add it?",
        "I haven't added anything.",
        "Shall I place the order?",
        "Once it's added, I'll show you the total.",
        "The dosa is in your cart.",
        "Your order was cancelled yesterday.",
        "I can't cancel it. I couldn't find it.",
    ],
)
def test_honest_words_are_fine(reply: str) -> None:
    assert find_false_claims(reply, set()) == []


def test_a_claim_is_fine_after_the_tool_worked() -> None:
    assert find_false_claims("I added it.", {"add_to_cart"}) == []
    assert find_false_claims("I added it.", {"search_restaurants"}) != []


def test_only_tools_that_worked_for_this_message_count() -> None:
    def use(name: str, result: str) -> list[dict]:
        call = {"id": name, "function": {"name": name}}
        return [
            {"role": "assistant", "content": "", "tool_calls": [call]},
            {"role": "tool", "tool_call_id": name, "content": result},
        ]

    user = {"role": "user", "content": "hello"}
    messages = [user, *use("cancel_order", "{}"), user, *use("search_restaurants", "{}")]
    messages += use("add_to_cart", "ALLERGEN_BLOCKED: Contains peanut.")
    assert list_tools_that_worked(messages) == {"search_restaurants"}
