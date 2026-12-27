"""Wrong prices and times in Genie's own words are noticed."""

import pytest

from app.agent.number_check import find_unknown_numbers

DATA = '{"name": "Masala Dosa", "price": 272, "eta_minutes": 19, "total": 1240}'


@pytest.mark.parametrize(
    ("reply", "unknown"),
    [
        ("Masala Dosa for ₹272, about 19 minutes.", []),
        ("The total is ₹1,240.", []),
        ("Masala Dosa for ₹227.", ["227"]),
        ("It arrives in 25 min.", ["25"]),
        ("I found 3 dosas, rated 4.9.", []),  # only prices and times are checked
    ],
)
def test_unknown_numbers(reply: str, unknown: list[str]) -> None:
    assert find_unknown_numbers(reply, DATA) == unknown
