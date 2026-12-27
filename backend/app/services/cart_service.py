"""The user's cart. Each user has one, with dishes from one restaurant."""

import logging
import uuid
from datetime import datetime

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.db.models import Cart, CartItem, Dish, Profile, Restaurant, User
from app.schemas.cart import MAX_QUANTITY, CartItemInput, CartItemOutput, CartOutput
from app.services import catalog_service, eta_service, safety_service

logger = logging.getLogger(__name__)

HIGH_VALUE = 2000  # rupees; orders above this need a second confirmation

# ---------- Change the cart ----------


async def change_cart(
    session: AsyncSession, profile: Profile, data: CartItemInput
) -> CartOutput:
    """Add a dish, change its quantity, or remove it."""
    if data.mode == "add" and data.quantity == 0:
        message = 'To remove a dish, send mode "set" with quantity 0.'
        raise AppError(422, "INVALID_INPUT", message)

    if data.exclude_allergens:
        await remember_allergens(session, profile, data.exclude_allergens)

    await lock_user(session, profile)
    dish = await session.get(Dish, data.dish_id.upper())
    if dish is None:
        raise AppError(404, "DISH_NOT_FOUND", "There is no dish with this id.")

    cart = await get_or_create_cart(session, profile)
    if data.quantity == 0:
        await remove_dish(session, cart, dish)
    else:
        await put_dish(session, cart, dish, profile, data)

    cart.version += 1  # makes any earlier order preview invalid
    await session.commit()
    logger.info("Cart changed: user %s, dish %s", profile.user_id, dish.id)
    return await view_cart(session, profile)


async def remember_allergens(
    session: AsyncSession, profile: Profile, allergens: list[str]
) -> None:
    """Save allergies from the chat before doing anything else.

    So they are kept even if the dish is then refused or removed.
    """
    await lock_user(session, profile)
    cart = await get_or_create_cart(session, profile)
    cart.extra_allergens = sorted(set(cart.extra_allergens + allergens))
    cart.version += 1  # makes any earlier order preview invalid
    await session.commit()
    session.expire(cart)  # read it again next time: another request may change it


async def forget_allergen(
    session: AsyncSession, profile: Profile, allergen: str
) -> CartOutput:
    """Stop avoiding an allergen from the chat, such as a friend's.

    Only a button on the website does this. Genie can't, and the profile stays as it is.
    """
    await lock_user(session, profile)
    cart = await get_or_create_cart(session, profile)
    cart.extra_allergens = [name for name in cart.extra_allergens if name != allergen]
    cart.version += 1  # makes any earlier order preview invalid
    await session.commit()
    logger.info("Chat allergen removed: user %s", profile.user_id)
    return await view_cart(session, profile)


async def put_dish(
    session: AsyncSession, cart: Cart, dish: Dish, profile: Profile, data: CartItemInput
) -> None:
    """Add a dish or set its quantity, but only if every check passes."""
    restaurant = await session.get_one(Restaurant, dish.restaurant_id)

    check_restaurant(restaurant)
    check_dish_is_safe(dish, profile, cart.extra_allergens)

    if cart.restaurant_id is not None and cart.restaurant_id != restaurant.id:
        if not data.replace_cart:
            current = await session.get_one(Restaurant, cart.restaurant_id)
            message = await other_restaurant_message(session, dish, restaurant, current)
            raise AppError(409, "CART_RESTAURANT_CONFLICT", message)
        await session.execute(delete(CartItem).where(CartItem.cart_id == cart.id))

    item = await session.get(CartItem, (cart.id, dish.id))
    if item is None:
        session.add(CartItem(cart_id=cart.id, dish_id=dish.id, quantity=data.quantity))
    elif data.mode == "set":
        item.quantity = data.quantity
    else:
        if item.quantity + data.quantity > MAX_QUANTITY:
            message = f"You can order at most {MAX_QUANTITY} of one dish."
            raise AppError(422, "QUANTITY_TOO_HIGH", message)
        item.quantity += data.quantity

    cart.restaurant_id = restaurant.id


async def other_restaurant_message(
    session: AsyncSession, dish: Dish, restaurant: Restaurant, current: Restaurant
) -> str:
    """Say why the dish can't join the cart. `current` is the cart's restaurant."""
    name = dish.name.split(" (")[0]  # any size: "Masala Dosa (Large)" -> "Masala Dosa"
    query = select(Dish.id).where(
        Dish.restaurant_id == current.id, Dish.name.startswith(name, autoescape=True)
    )
    if await session.scalar(query.limit(1)) is None:
        return (
            f"{current.name}, the restaurant in your cart, doesn't have {name}. "
            f"{restaurant.name} does, but one cart holds food from one restaurant."
        )
    return (
        f"{dish.name} is from {restaurant.name}, but your cart has dishes from "
        f"{current.name}. One cart holds food from one restaurant."
    )


async def remove_dish(session: AsyncSession, cart: Cart, dish: Dish) -> None:
    """Always allowed, even if the dish is unsafe or the restaurant has closed."""
    item = await session.get(CartItem, (cart.id, dish.id))
    if item is not None:
        await session.delete(item)
        await session.flush()

    items_left = await get_items(session, cart)
    if not items_left:
        cart.restaurant_id = None  # an empty cart can use any restaurant


# ---------- Checks ----------


async def check_cart(session: AsyncSession, cart: Cart, profile: Profile) -> None:
    """Check the whole cart again, just before a preview or an order."""
    restaurant = await session.get_one(Restaurant, cart.restaurant_id)
    check_restaurant(restaurant)
    too_far = eta_service.get_too_far_reason(restaurant, profile)
    if too_far:
        raise AppError(409, "TOO_FAR_TO_DELIVER", too_far)
    for _, dish in await get_items(session, cart):
        check_dish_is_safe(dish, profile, cart.extra_allergens)


def check_restaurant(restaurant: Restaurant) -> None:
    if not restaurant.is_open:
        raise AppError(409, "RESTAURANT_CLOSED", f"{restaurant.name} is closed.")


def check_dish_is_safe(dish: Dish, profile: Profile, extra_allergens: list[str]) -> None:
    reasons = safety_service.get_allergy_reasons(dish, profile, extra_allergens)
    if reasons:
        message = f"{dish.name} can't be ordered: {', '.join(reasons)}."
        raise AppError(409, "ALLERGEN_BLOCKED", message)

    reasons = safety_service.get_diet_reasons(dish, profile)
    if reasons:
        message = f"{dish.name} can't be ordered: {', '.join(reasons)}."
        raise AppError(409, "DIET_BLOCKED", message)


# ---------- View the cart ----------


async def view_cart(session: AsyncSession, profile: Profile) -> CartOutput:
    cart = await get_active_cart(session, profile.user_id)
    if cart is None or cart.restaurant_id is None:
        return CartOutput(
            restaurant_id=None,
            restaurant_name=None,
            items=[],
            total=0,
            eta_minutes=None,
            eta_is_approximate=not eta_service.has_exact_location(profile),
            extra_allergens=cart.extra_allergens if cart else [],
            problems=[],
            warnings=[],
        )

    restaurant = await session.get_one(Restaurant, cart.restaurant_id)
    problems = catalog_service.get_restaurant_problems(restaurant)
    too_far = eta_service.get_too_far_reason(restaurant, profile)
    if too_far:
        problems.append(too_far)

    items = []
    total = 0
    longest_prep = 0  # the kitchen cooks the dishes at the same time
    for item, dish in await get_items(session, cart):
        line_total = dish.price * item.quantity
        total += line_total
        longest_prep = max(longest_prep, dish.prep_minutes)
        items.append(
            CartItemOutput(
                dish_id=dish.id,
                name=dish.name,
                quantity=item.quantity,
                unit_price=dish.price,
                line_total=line_total,
            )
        )
        # Check again: the profile may have changed since the dish was added.
        reasons = safety_service.get_blocked_reasons(dish, profile, cart.extra_allergens)
        for reason in reasons:
            problems.append(f"{dish.name}: {reason}")

    road_km = eta_service.get_road_km(restaurant, profile)
    return CartOutput(
        restaurant_id=restaurant.id,
        restaurant_name=restaurant.name,
        items=items,
        total=total,
        eta_minutes=eta_service.get_eta_minutes(longest_prep, road_km),
        eta_is_approximate=not eta_service.has_exact_location(profile),
        extra_allergens=cart.extra_allergens,
        problems=problems,
        warnings=get_warnings(restaurant, profile, total),
    )


def get_warnings(restaurant: Restaurant, profile: Profile, total: int) -> list[str]:
    warnings = []
    if profile.default_budget is not None and total > profile.default_budget:
        warnings.append(f"The total is over your budget of ₹{profile.default_budget}.")
    if total > HIGH_VALUE:
        warnings.append(f"Orders above ₹{HIGH_VALUE} need a second confirmation.")
    time_now = datetime.now(catalog_service.INDIA_TIME).time()
    if not catalog_service.is_within_hours(restaurant.open_hours, time_now):
        hours = restaurant.open_hours
        warnings.append(f"The restaurant may be closed now. Its hours are {hours}.")
    return warnings


# ---------- Database helpers ----------


async def lock_user(session: AsyncSession, profile: Profile) -> None:
    """Make this user's cart, order and profile changes wait for each other.

    Without it, two clicks at the same moment could overwrite one another.
    The lock ends when the change is saved or refused.
    """
    query = select(User.id).where(User.id == profile.user_id).with_for_update()
    await session.execute(query)
    await session.refresh(profile)  # it may have changed while we waited


async def cancel_previews(session: AsyncSession, user_id: uuid.UUID) -> None:
    """A new cart version makes every earlier order preview invalid."""
    cart = await get_active_cart(session, user_id)
    if cart is not None:
        cart.version += 1


async def empty_cart(session: AsyncSession, user_id: uuid.UUID) -> None:
    """Remove every dish. Allergies mentioned in the chat stay on the cart."""
    cart = await get_active_cart(session, user_id)
    if cart is not None:
        await session.execute(delete(CartItem).where(CartItem.cart_id == cart.id))
        cart.restaurant_id = None


async def get_active_cart(session: AsyncSession, user_id: uuid.UUID) -> Cart | None:
    query = select(Cart).where(Cart.user_id == user_id, Cart.status == "active")
    return await session.scalar(query)


async def get_or_create_cart(session: AsyncSession, profile: Profile) -> Cart:
    cart = await get_active_cart(session, profile.user_id)
    if cart is None:
        cart = Cart(user_id=profile.user_id, extra_allergens=[], version=1)
        session.add(cart)
        await session.flush()  # the database creates cart.id here
    return cart


async def get_items(session: AsyncSession, cart: Cart) -> list:
    """Return each cart item together with its dish."""
    query = (
        select(CartItem, Dish)
        .join(Dish, Dish.id == CartItem.dish_id)
        .where(CartItem.cart_id == cart.id)
        .order_by(Dish.id)
    )
    return list(await session.execute(query))
