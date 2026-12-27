"""Checks Genie's own words before the user sees them.

Two things can be checked with plain code:
1. Prices and delivery times: is the number in the data that the AI was given?
2. "I added it to your cart": did that really happen?

The order question isn't checked here, because our code writes it.
"""

import re
from itertools import combinations
from typing import Any

PRICE = r"₹\s?(\d[\d,]*)"  # ₹1,240
MINUTES = r"(\d+)\s?min"  # 19 min, 19 minutes

I_DID = r"\bI(?:'ve| have)?(?: just| now| also)? "  # "I ", "I've ", "I have just "
IT_IS = r"\b(?:is|are|has been|have been)(?: now)? "  # "is ", "has been "

# What Genie may say it did, and the tools that really do it.
CLAIMS = [
    (rf"(?:{I_DID}|{IT_IS})added\b", {"add_to_cart", "save_allergy"}),
    (rf"{I_DID}removed\b", {"add_to_cart"}),  # quantity 0 removes a dish
    (rf"{I_DID}saved\b", {"save_allergy"}),
    (rf"{I_DID}cancelled\b", {"cancel_order"}),
    # The AI has no tool for this. Our code places the order and tells the user.
    (rf"{I_DID}(?:placed|ordered)\b", set()),
]


def find_problems(
    reply: str, last_reply: str, known_text: str, tools_that_worked: set[str]
) -> list[str]:
    """What looks wrong in the reply, in words that the AI can use to correct it.

    known_text is everything the AI was told: the tool results, the cart and the chat.
    last_reply is what Genie said before. "₹69 cheaper" can be about the prices in it.
    """
    problems = []
    unknown = find_unknown_numbers(reply, last_reply, known_text)
    if unknown:
        problems.append(f"These numbers aren't in the data: {', '.join(unknown)}.")
    for claim in find_false_claims(reply, tools_that_worked):
        problems.append(f'You wrote "{claim}", but that didn\'t happen now.')
    return problems


def find_unknown_numbers(reply: str, last_reply: str, known_text: str) -> list[str]:
    known = {to_number(text) for text in re.findall(r"\d[\d,]*", known_text)}
    unknown = []
    for pattern in (PRICE, MINUTES):
        written = [to_number(text) for text in re.findall(pattern, reply)]
        before = [to_number(text) for text in re.findall(pattern, last_reply)]
        correct = [number for number in written + before if number in known]
        allowed = known | list_sums(correct)
        unknown += [str(number) for number in written if number not in allowed]
    return unknown


def to_number(text: str) -> int:
    return int(text.replace(",", ""))


def list_sums(numbers: list[int]) -> set[int]:
    """Everything Genie may work out from these correct numbers.

    For "₹272 + ₹341 = ₹613", "₹69 cheaper" and "two for ₹544".
    """
    numbers = numbers[:8]  # more would give too many combinations
    sums = set()
    for count in range(2, len(numbers) + 1):
        sums |= {sum(group) for group in combinations(numbers, count)}
    for one, other in combinations(numbers, 2):
        sums.add(abs(one - other))
    for number in numbers:
        sums |= {number * quantity for quantity in range(2, 11)}
    return sums


def find_false_claims(reply: str, tools_that_worked: set[str]) -> list[str]:
    text = reply.replace("’", "'")
    claims = []
    for pattern, tools in CLAIMS:
        found = re.search(pattern, text, re.IGNORECASE)
        if found and not tools & tools_that_worked:
            claims.append(found.group())
    return claims


def list_tools_that_worked(messages: list[dict[str, Any]]) -> set[str]:
    """The tools that worked since the user's last message."""
    names = {}
    worked = set()
    for message in messages:
        if message["role"] == "user":
            worked = set()  # a new message, so start again
        for call in message.get("tool_calls", []):
            names[call["id"]] = call["function"]["name"]
        # A result is JSON. An error looks like "ALLERGEN_BLOCKED: ...".
        if message["role"] == "tool" and message["content"].startswith("{"):
            worked.add(names[message["tool_call_id"]])
    return worked
