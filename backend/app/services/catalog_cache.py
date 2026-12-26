"""Reads restaurants with their dishes: from Redis if they are saved there, else from the database.

Only the plain menu is saved, never a finished search. A search is filtered for one user,
so another user could get a dish that they are allergic to.
The cart and the orders don't use this. They always read the database.
"""

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import read_cache, save_cache
from app.db.models import Dish, Restaurant

Catalog = tuple[list[Restaurant], list[Dish]]


def city_key(city: str) -> str:
    return f"catalog:city:{city}"


def menu_key(restaurant_id: str) -> str:
    return f"catalog:menu:{restaurant_id}"


async def get_city(session: AsyncSession, city: str) -> Catalog:
    """The open restaurants of a city, with all their dishes."""
    saved = await read_cache(city_key(city))
    if saved:
        return from_json(saved)

    query = (
        select(Restaurant)
        .where(Restaurant.city == city, Restaurant.is_open)
        .order_by(Restaurant.id)
    )
    restaurants = list(await session.scalars(query))
    dishes = await get_dishes(session, restaurants)
    await save_cache(city_key(city), to_json(restaurants, dishes))
    return restaurants, dishes


async def get_closed_names(session: AsyncSession, city: str) -> list[str]:
    """Needed only when a search finds nothing, so it isn't saved in Redis."""
    query = (
        select(Restaurant.name)
        .where(Restaurant.city == city, Restaurant.is_open.is_(False))
        .order_by(Restaurant.id)
    )
    return list(await session.scalars(query))


async def get_restaurant(session: AsyncSession, restaurant_id: str) -> Catalog:
    """One restaurant with its dishes. Both lists are empty if it doesn't exist."""
    saved = await read_cache(menu_key(restaurant_id))
    if saved:
        return from_json(saved)

    restaurant = await session.get(Restaurant, restaurant_id)
    if restaurant is None:
        return [], []
    dishes = await get_dishes(session, [restaurant])
    await save_cache(menu_key(restaurant_id), to_json([restaurant], dishes))
    return [restaurant], dishes


async def get_dishes(session: AsyncSession, restaurants: list[Restaurant]) -> list[Dish]:
    """Get the dishes of all these restaurants with one query."""
    ids = [restaurant.id for restaurant in restaurants]
    query = select(Dish).where(Dish.restaurant_id.in_(ids)).order_by(Dish.id)
    return list(await session.scalars(query))


# ---------- To and from JSON ----------


def to_json(restaurants: list[Restaurant], dishes: list[Dish]) -> dict[str, Any]:
    return {
        "restaurants": [to_row(restaurant) for restaurant in restaurants],
        "dishes": [to_row(dish) for dish in dishes],
    }


def to_row(item: Restaurant | Dish) -> dict[str, Any]:
    row = {column.name: getattr(item, column.name) for column in item.__table__.columns}
    row["rating"] = float(row["rating"])  # JSON has no Decimal
    row.pop("description", None)  # some contain hidden instructions, and nobody needs them
    return row


def from_json(saved: dict[str, Any]) -> Catalog:
    restaurants = [Restaurant(**row) for row in saved["restaurants"]]
    dishes = [Dish(**row) for row in saved["dishes"]]
    return restaurants, dishes
