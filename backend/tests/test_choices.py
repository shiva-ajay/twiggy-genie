"""The API and the database must allow exactly the same values."""

from typing import get_args

from app.db.models import base
from app.db.seed import load_rows
from app.schemas import catalog, user


def test_choices_match() -> None:
    assert set(get_args(user.Diet)) == set(base.DIETS)
    assert set(get_args(user.Allergen)) == set(base.ALLERGENS)
    cuisines = {row["cuisine"] for row in load_rows("restaurants.json")}
    assert set(get_args(catalog.Cuisine)) == cuisines
    assert set(get_args(user.City)) == {row["city"] for row in load_rows("restaurants.json")}
