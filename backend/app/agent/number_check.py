"""Finds prices and delivery times in Genie's reply that aren't in our data.

The order question is written by our code, so its numbers are always right. In a normal
reply the AI writes them itself. We only log a mismatch: a correct sum, such as two dishes
together, can look like one too, so blocking the reply would be wrong.
"""

import re

PRICE = r"₹\s?(\d[\d,]*)"  # ₹1,240
MINUTES = r"(\d+)\s?min"  # 19 min, 19 minutes


def find_unknown_numbers(reply: str, known_text: str) -> list[str]:
    """known_text is everything the AI was told: the tool results, the cart and the chat."""
    known = {number.replace(",", "") for number in re.findall(r"\d[\d,]*", known_text)}
    written = re.findall(PRICE, reply) + re.findall(MINUTES, reply)
    return [number for number in written if number.replace(",", "") not in known]
