"""Orders: preview, place, track and cancel.

An order can only be placed with a confirmation id, and only a preview creates one.
So nobody, including an AI assistant, can order without a preview first.
"""

import logging
import math
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError
from app.db.models import Cart, Confirmation, Order, OrderItem, Profile, Restaurant
from app.schemas.cart import CartItemOutput
from app.schemas.order import OrderOutput, OrderSummary, PlaceOrderInput, PreviewOutput
from app.services import cart_service, eta_service

logger = logging.getLogger(__name__)

MAX_ORDERS_LISTED = 50

# ---------- Preview ----------


async def preview_order(session: AsyncSession, profile: Profile) -> PreviewOutput:
    """Show the final order and create a confirmation id for it."""
    await cart_service.lock_user(session, profile)

    cart = await cart_service.get_active_cart(session, profile.user_id)
    if cart is None or cart.restaurant_id is None:
        raise AppError(409, "CART_EMPTY", "The cart is empty. Add a dish first.")
    await cart_service.check_cart(session, cart, profile)

    cart_output = await cart_service.view_cart(session, profile)
    minutes = get_settings().confirmation_ttl_minutes
    confirmation = Confirmation(
        id=secrets.token_urlsafe(24),  # random, so it can't be guessed
        user_id=profile.user_id,
        cart_id=cart.id,
        cart_version=cart.version,
        total=cart_output.total,
        expires_at=datetime.now(UTC) + timedelta(minutes=minutes),
    )
    session.add(confirmation)
    await session.commit()

    logger.info("Order preview: user %s", profile.user_id)
    return PreviewOutput(
        confirmation_id=confirmation.id,
        expires_at=confirmation.expires_at,
        cart=cart_output,
        address=profile.address,
        address_note=get_address_note(profile),
        required_acknowledgements=get_required_acknowledgements(
            profile, cart_output.total
        ),
    )


def get_address_note(profile: Profile) -> str | None:
    """An order without an address is allowed, so say it. Otherwise an AI may wait for one."""
    if profile.address:
        return None
    place = f"the centre of {profile.city}"
    if eta_service.has_exact_location(profile):
        place = "the saved map location"
    return f"No address is saved, so this order goes to {place}. It can still be placed."


def get_required_acknowledgements(profile: Profile, total: int) -> list[str]:
    """Return the extra things the user must agree to for this total."""
    required = []
    if total > cart_service.HIGH_VALUE:
        required.append("high_value")
    if profile.default_budget is not None and total > profile.default_budget:
        required.append("over_budget")
    return required


# ---------- Place ----------


async def place_order(
    session: AsyncSession, profile: Profile, data: PlaceOrderInput
) -> OrderOutput:
    """Place the order, but only if the confirmation and the cart pass every check."""
    # The lock means two clicks can't both use the same confirmation.
    await cart_service.lock_user(session, profile)

    confirmation = await get_valid_confirmation(session, profile, data.confirmation_id)
    cart = await session.get_one(Cart, confirmation.cart_id)
    if cart.status != "active" or cart.version != confirmation.cart_version:
        message = "Something changed after the preview. Preview the order again."
        raise AppError(409, "CART_CHANGED", message)

    # Check again: the restaurant may have closed since the preview.
    await cart_service.check_cart(session, cart, profile)

    for name in get_required_acknowledgements(profile, confirmation.total):
        if name not in data.acknowledgements:
            message = (
                f"The total is ₹{confirmation.total}. "
                f"Ask the user to agree, then send the acknowledgement: {name}."
            )
            raise AppError(409, "ACKNOWLEDGEMENT_REQUIRED", message)

    order = await create_order(session, profile, cart, confirmation)
    confirmation.used_at = datetime.now(UTC)
    cart.status = "ordered"
    await session.flush()  # the database allows only one active cart at a time
    # Start the next cart, and keep the allergies the user mentioned in the chat.
    new_cart = Cart(user_id=profile.user_id, extra_allergens=cart.extra_allergens)
    session.add(new_cart)
    await session.commit()

    logger.info("Order placed: user %s, order %s", profile.user_id, order.id)
    return await order_output(session, order)


async def get_valid_confirmation(
    session: AsyncSession, profile: Profile, confirmation_id: str
) -> Confirmation:
    confirmation = await session.get(Confirmation, confirmation_id)
    # Someone else's confirmation gets the same reply as one that doesn't exist.
    if confirmation is None or confirmation.user_id != profile.user_id:
        message = "This confirmation id isn't valid. Preview the order first."
        raise AppError(409, "CONFIRMATION_INVALID", message)
    if confirmation.used_at is not None:
        message = "This confirmation id was already used to place an order."
        raise AppError(409, "CONFIRMATION_USED", message)
    if confirmation.expires_at <= datetime.now(UTC):
        message = "This confirmation id has expired. Preview the order again."
        raise AppError(409, "CONFIRMATION_EXPIRED", message)
    return confirmation


async def create_order(
    session: AsyncSession, profile: Profile, cart: Cart, confirmation: Confirmation
) -> Order:
    items = await cart_service.get_items(session, cart)
    prep_minutes = max(dish.prep_minutes for item, dish in items)

    restaurant = await session.get_one(Restaurant, cart.restaurant_id)
    road_km = eta_service.get_road_km(restaurant, profile)
    eta_minutes = eta_service.get_eta_minutes(prep_minutes, road_km)

    order = Order(
        user_id=profile.user_id,
        restaurant_id=restaurant.id,
        confirmation_id=confirmation.id,
        total=confirmation.total,
        address=profile.address,
        prep_minutes=prep_minutes,
        travel_minutes=eta_minutes - prep_minutes,
        placed_at=datetime.now(UTC),
    )
    session.add(order)
    await session.flush()  # the database creates order.id here

    for item, dish in items:
        # Copy the name and price, so this order never changes later.
        order_item = OrderItem(
            order_id=order.id,
            dish_id=dish.id,
            name=dish.name,
            unit_price=dish.price,
            quantity=item.quantity,
        )
        session.add(order_item)
    return order


# ---------- List, track and cancel ----------


async def list_orders(session: AsyncSession, profile: Profile) -> list[OrderSummary]:
    """The user's latest orders, newest first."""
    query = (
        select(Order, Restaurant)
        .join(Restaurant, Restaurant.id == Order.restaurant_id)
        .where(Order.user_id == profile.user_id)
        .order_by(Order.placed_at.desc())
        .limit(MAX_ORDERS_LISTED)
    )
    rows = list(await session.execute(query))
    items = await get_order_items(session, [order.id for order, restaurant in rows])
    now = datetime.now(UTC)
    summaries = []
    for order, restaurant in rows:
        summaries.append(
            OrderSummary(
                id=order.id,
                status=get_status(order, now),
                restaurant_name=restaurant.name,
                city=restaurant.city,
                items=[item_output(item) for item in items if item.order_id == order.id],
                total=order.total,
                address=order.address,
                placed_at=order.placed_at,
                minutes_left=get_minutes_left(order, now),
                seconds_left=get_seconds_left(order, now),
                clock_speed=get_settings().sim_speed,
            )
        )
    return summaries


async def get_order_items(
    session: AsyncSession, order_ids: list[uuid.UUID]
) -> list[OrderItem]:
    """Get the dishes of all these orders with one query."""
    query = (
        select(OrderItem)
        .where(OrderItem.order_id.in_(order_ids))
        .order_by(OrderItem.dish_id)
    )
    return list(await session.scalars(query))


def item_output(item: OrderItem) -> CartItemOutput:
    return CartItemOutput(
        dish_id=item.dish_id,
        name=item.name,
        quantity=item.quantity,
        unit_price=item.unit_price,
        line_total=item.unit_price * item.quantity,
    )


async def track_order(
    session: AsyncSession, profile: Profile, order_id: uuid.UUID
) -> OrderOutput:
    order = await get_own_order(session, profile, order_id)
    return await order_output(session, order)


async def cancel_order(
    session: AsyncSession, profile: Profile, order_id: uuid.UUID
) -> OrderOutput:
    await cart_service.lock_user(session, profile)
    order = await get_own_order(session, profile, order_id)

    status = get_status(order, datetime.now(UTC))
    if not can_cancel(status):
        message = f"This order can't be cancelled, because it is {status}."
        raise AppError(409, "CANNOT_CANCEL", message)

    order.cancelled_at = datetime.now(UTC)
    await session.commit()
    logger.info("Order cancelled: user %s, order %s", profile.user_id, order.id)
    return await order_output(session, order)


async def get_own_order(
    session: AsyncSession, profile: Profile, order_id: uuid.UUID
) -> Order:
    order = await session.get(Order, order_id)
    # Someone else's order gets the same reply as one that doesn't exist.
    if order is None or order.user_id != profile.user_id:
        raise AppError(404, "ORDER_NOT_FOUND", "You have no order with this id.")
    return order


# ---------- Order status ----------


def get_minutes_passed(order: Order, now: datetime) -> float:
    """Minutes since the order was placed. SIM_SPEED makes time run faster for demos."""
    seconds = (now - order.placed_at).total_seconds()
    return seconds / 60 * get_settings().sim_speed


def get_status(order: Order, now: datetime) -> str:
    """Work out the status from the time, so no background job has to update it."""
    if order.cancelled_at is not None:
        return "CANCELLED"
    minutes = get_minutes_passed(order, now)
    if minutes < 1:
        return "PLACED"
    if minutes < 2:
        return "ACCEPTED"
    if minutes < order.prep_minutes:
        return "PREPARING"
    if minutes < order.prep_minutes + order.travel_minutes:
        return "OUT_FOR_DELIVERY"
    return "DELIVERED"


def can_cancel(status: str) -> bool:
    """Users can cancel until the food leaves the restaurant."""
    return status in ("PLACED", "ACCEPTED", "PREPARING")


def get_seconds_left(order: Order, now: datetime) -> int:
    if order.cancelled_at is not None:
        return 0
    eta_minutes = order.prep_minutes + order.travel_minutes
    minutes_left = eta_minutes - get_minutes_passed(order, now)
    return max(0, math.ceil(minutes_left * 60))


def get_minutes_left(order: Order, now: datetime) -> int:
    return math.ceil(get_seconds_left(order, now) / 60)


async def order_output(session: AsyncSession, order: Order) -> OrderOutput:
    now = datetime.now(UTC)
    status = get_status(order, now)
    restaurant = await session.get_one(Restaurant, order.restaurant_id)

    items = await get_order_items(session, [order.id])

    return OrderOutput(
        id=order.id,
        status=status,
        restaurant_id=restaurant.id,
        restaurant_name=restaurant.name,
        items=[item_output(item) for item in items],
        total=order.total,
        address=order.address,
        placed_at=order.placed_at,
        eta_minutes=order.prep_minutes + order.travel_minutes,
        minutes_left=get_minutes_left(order, now),
        can_cancel=can_cancel(status),
    )
