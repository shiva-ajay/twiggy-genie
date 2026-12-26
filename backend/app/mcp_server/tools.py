"""The 8 MCP tools.

Each tool only calls a service, exactly like the REST endpoints do, so the
same rules apply. The AI reads each docstring to decide which tool to use.
"""
# The [] defaults below are safe: nothing changes them.
# ruff: noqa: B006

import logging
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated, Literal

from mcp.server.auth.middleware.auth_context import get_access_token
from mcp.server.mcpserver.exceptions import ToolError
from pydantic import Field
from sqlalchemy.exc import OperationalError
from sqlalchemy.exc import TimeoutError as NoFreeConnection
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError, not_authenticated
from app.core.rate_limits import MINUTE, check_limit
from app.db.models import Profile
from app.db.session import get_session_factory
from app.schemas.cart import MAX_QUANTITY, CartItemInput, CartOutput
from app.schemas.catalog import CuisineInput, MenuOutput, SearchFilters, SearchOutput, Sort
from app.schemas.order import Acknowledgement, OrderOutput, PlaceOrderInput, PreviewOutput
from app.schemas.user import AllergenList
from app.services import cart_service, catalog_service, order_service, user_service

logger = logging.getLogger(__name__)


@asynccontextmanager
async def start_tool(name: str) -> AsyncIterator[tuple[AsyncSession, Profile]]:
    """Every tool starts here: open the database and find who is calling.

    The user comes from the token, never from the AI. If a rule refuses the
    request, the AI gets the same code and message as REST.
    """
    try:
        token = get_access_token()
        if token is None:
            raise not_authenticated()
        # client_id is the user id, see auth.py.
        await check_limit("mcp", token.client_id, get_settings().mcp_per_minute, MINUTE)
        async with get_session_factory()() as session:
            user = await user_service.get_user_by_token(session, token.token)
            logger.info("MCP tool %s: user %s", name, user.id)
            yield session, await user_service.get_profile(session, user)
    except AppError as error:
        logger.info("MCP tool %s refused: %s", name, error.code)
        raise ToolError(f"{error.code}: {error.message}") from error
    except (OperationalError, NoFreeConnection) as error:
        logger.error("Database problem: %s", error)
        message = "DATABASE_UNAVAILABLE: The database can't be reached. Try again in a moment."
        raise ToolError(message) from error


# ---------- Finding food ----------


async def search_restaurants(
    query: Annotated[
        str | None, Field(max_length=100, description="Words in the dish or restaurant name")
    ] = None,
    cuisine: CuisineInput | None = None,
    veg_only: bool = False,
    max_price: Annotated[int | None, Field(gt=0, description="Rupees, per dish")] = None,
    min_rating: Annotated[
        float | None, Field(ge=0, le=5, description="Restaurant rating")
    ] = None,
    min_spice: Annotated[
        int | None, Field(ge=0, le=5, description="3 or more is spicy")
    ] = None,
    max_spice: Annotated[int | None, Field(ge=0, le=5)] = None,
    max_eta_minutes: Annotated[
        int | None, Field(gt=0, description="Longest delivery time, in minutes")
    ] = None,
    exclude_allergens: Annotated[
        AllergenList, Field(description="Avoid these as well as the profile's allergens")
    ] = [],
    sort: Annotated[
        Sort,
        Field(description="What comes first: best rated, fastest, cheapest or nearest"),
    ] = "rating",
    limit: Annotated[
        int, Field(ge=1, le=20, description="Most restaurants to return")
    ] = 10,
    show: Annotated[
        Literal["dishes", "restaurants"],
        Field(description='"restaurants" if the user asks for places, not for food'),
    ] = "dishes",
) -> SearchOutput:
    """Find open restaurants in the user's city, with up to 3 matching dishes each.

    The user's saved diet and allergies always apply. If the user mentions
    another allergy, put it in exclude_allergens. If nothing matches, `message`
    says why: tell the user, and don't loosen a filter without asking.
    If corrected_query is set, the spelling was corrected: say what you searched for.
    If the cart has dishes and their restaurant has a match, it comes first:
    choose from it, because a cart holds food from one restaurant. With show
    "restaurants", only sort decides the order.
    """
    filters = SearchFilters(
        query=query,
        cuisine=cuisine,
        veg_only=veg_only,
        max_price=max_price,
        min_rating=min_rating,
        min_spice=min_spice,
        max_spice=max_spice,
        max_eta_minutes=max_eta_minutes,
        exclude_allergens=exclude_allergens,
        sort=sort,
        limit=limit,
    )
    async with start_tool("search_restaurants") as (session, profile):
        first_restaurant_id = None
        if show == "dishes":
            cart = await cart_service.get_active_cart(session, profile.user_id)
            first_restaurant_id = cart.restaurant_id if cart else None
        return await catalog_service.search_restaurants(
            session, profile, filters, first_restaurant_id=first_restaurant_id
        )


async def get_menu(
    restaurant_id: Annotated[
        str, Field(pattern=r"^[Rr][0-9]+$", max_length=10, description="Such as R085")
    ],
) -> MenuOutput:
    """List all dishes of one restaurant.

    can_add says whether this user may order the dish, and blocked_reasons says
    why not. Allergies saved in the profile or on the cart are checked here. For
    one the user has only just mentioned, also look at each dish's allergens.
    If message is set, the restaurant can't deliver to this user: tell them why,
    and don't add its dishes.
    """
    async with start_tool("get_menu") as (session, profile):
        return await catalog_service.get_menu(session, profile, restaurant_id)


# ---------- Cart ----------


async def add_to_cart(
    dish_id: Annotated[
        str, Field(pattern=r"^[Dd][0-9]+$", max_length=10, description="Such as D2114")
    ],
    quantity: Annotated[int, Field(ge=0, le=MAX_QUANTITY)] = 1,
    mode: Annotated[
        Literal["add", "set"],
        Field(description="add = this many more. set = exactly this many; 0 removes it"),
    ] = "add",
    replace_cart: Annotated[
        bool,
        Field(description="Empty the cart if it is from another restaurant. Ask the user first"),
    ] = False,
    exclude_allergens: Annotated[
        AllergenList,
        Field(description="Allergies the user mentioned in the chat. The cart remembers them"),
    ] = [],
) -> CartOutput:
    """Add a dish to the cart, change its quantity, or remove it.

    For "make it two", use mode "set" with quantity 2. To remove a dish, use
    mode "set" with quantity 0. A cart holds dishes from one restaurant only.
    If a dish is refused for an allergy or diet, never try to get around it:
    offer the user another dish. Tell the user about any problems or
    warnings in the reply.
    """
    data = CartItemInput(
        dish_id=dish_id,
        quantity=quantity,
        mode=mode,
        replace_cart=replace_cart,
        exclude_allergens=exclude_allergens,
    )
    async with start_tool("add_to_cart") as (session, profile):
        return await cart_service.change_cart(session, profile, data)


async def view_cart() -> CartOutput:
    """Show the cart: dishes, total in rupees and delivery time.

    `problems` must be fixed before ordering. `warnings` should be told to the user.
    """
    async with start_tool("view_cart") as (session, profile):
        return await cart_service.view_cart(session, profile)


# ---------- Orders ----------


async def preview_order() -> PreviewOutput:
    """Show the final order and get the confirmation_id needed to place it.

    This does not place the order. Show the user the dishes, total, address,
    delivery time and warnings, then ask for a clear yes. If address is empty,
    show address_note instead: the order can still be placed. If
    required_acknowledgements is not empty, ask about each one as well:
    high_value = the total is above Rs 2,000, over_budget = it is above the
    user's budget.
    """
    async with start_tool("preview_order") as (session, profile):
        return await order_service.preview_order(session, profile)


async def place_order(
    confirmation_id: Annotated[
        str,
        Field(pattern=r"^[A-Za-z0-9_-]+$", max_length=100, description="From preview_order"),
    ],
    acknowledgements: Annotated[
        list[Acknowledgement],
        Field(description="Only what the user has agreed to, from the preview"),
    ] = [],
) -> OrderOutput:
    """Place the order that preview_order showed.

    Call this only after the user has seen the preview and said yes to it. Each
    confirmation_id works once, expires after a few minutes, and stops working
    if the cart changes. If it is refused, call preview_order and ask again.
    """
    data = PlaceOrderInput(
        confirmation_id=confirmation_id, acknowledgements=acknowledgements
    )
    async with start_tool("place_order") as (session, profile):
        return await order_service.place_order(session, profile, data)


async def track_order(order_id: uuid.UUID) -> OrderOutput:
    """Get an order's status and the minutes left until delivery."""
    async with start_tool("track_order") as (session, profile):
        return await order_service.track_order(session, profile, order_id)


async def cancel_order(order_id: uuid.UUID) -> OrderOutput:
    """Cancel an order. Only call this when the user asks for it.

    Possible until the food leaves the restaurant.
    """
    async with start_tool("cancel_order") as (session, profile):
        return await order_service.cancel_order(session, profile, order_id)
