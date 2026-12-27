"""Restaurant search and menus."""

import logging
import string
from datetime import datetime, time, timedelta, timezone
from difflib import get_close_matches

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.db.models import Cart, Dish, Profile, Restaurant
from app.schemas.catalog import (
    ChoicesOutput,
    DishOutput,
    MenuOutput,
    RestaurantOutput,
    RestaurantResult,
    SearchFilters,
    SearchOutput,
)
from app.services import catalog_cache, eta_service, safety_service

logger = logging.getLogger(__name__)

INDIA_TIME = timezone(timedelta(hours=5, minutes=30))
TOP_DISHES = 3
SIMILAR_ENOUGH = 0.75  # "idly" becomes "idli", but "pizza" stays "pizza"
# People ask for these, but no dish name has the word. Names are without the size.
KINDS_OF_FOOD = {
    "snacks": [
        "Bhel Puri", "Chicken Kathi Roll", "Dabeli", "Medu Vada", "Pani Puri", "Pav Bhaji",
        "Sprouts Chaat", "Vada Pav",
    ],
    "starters": ["Chilli Paneer", "Fish Fry", "Medu Vada", "Veg Manchurian"],
    "breakfast": [
        "Aloo Paratha", "Idli Sambar", "Masala Dosa", "Medu Vada", "Mysore Masala Dosa",
        "Rava Upma",
    ],
    "sweets": ["Chocolate Brownie", "Fruit Custard", "Gulab Jamun", "Peanut Chikki", "Rasmalai"],
}  # fmt: skip
PUNCTUATION_TO_SPACES = str.maketrans(dict.fromkeys(string.punctuation, " "))

# ---------- Search ----------


async def search_restaurants(
    session: AsyncSession,
    profile: Profile,
    filters: SearchFilters,
    dish_name: str | None = None,
    offset: int = 0,
    first_restaurant_id: str | None = None,
) -> SearchOutput:
    """dish_name looks only at dishes, because "Dosa Cafe" also sells idli.

    offset skips the restaurants that the website already shows.
    first_restaurant_id comes first if it has a match: Genie uses it for the cart's restaurant.
    """
    in_city, all_dishes = await catalog_cache.get_city(session, profile.city)
    restaurants = [r for r in in_city if not eta_service.get_too_far_reason(r, profile)]
    chat_allergens = await get_chat_allergens(session, profile)
    extra_allergens = filters.exclude_allergens + chat_allergens
    typed = remove_punctuation(filters.query or "")
    query = correct_spelling(typed, in_city, all_dishes)

    results = []
    # Why dishes were left out. Needed only if nothing is left.
    is_sold = False
    blocked_reasons = set()  # such as "Contains peanut"
    suits_user = False
    too_slow = []  # delivery times that were over the limit
    for restaurant in restaurants:
        road_km = eta_service.get_road_km(restaurant, profile)

        good_dishes = []
        for dish in all_dishes:
            if dish.restaurant_id != restaurant.id:
                continue
            # First: is it what the user asked for?
            if not matches_words(restaurant, dish, query):
                continue
            if dish_name and not has_every_word(dish.name, dish_name):
                continue
            if filters.cuisine and restaurant.cuisine != filters.cuisine:
                continue
            is_sold = True
            # Then: can this user have it?
            reasons = safety_service.get_blocked_reasons(dish, profile, extra_allergens)
            if reasons:
                blocked_reasons.update(reasons)
                continue
            suits_user = True
            # Last: does it fit the limits?
            if not matches_filters(restaurant, dish, filters):
                continue
            eta = eta_service.get_eta_minutes(dish.prep_minutes, road_km)
            if filters.max_eta_minutes is not None and eta > filters.max_eta_minutes:
                too_slow.append(eta)
                continue
            good_dishes.append(dish_output(dish, eta, blocked_reasons=[]))

        if good_dishes:
            good_dishes.sort(key=lambda dish: dish.rating, reverse=True)
            if filters.sort == "time":
                good_dishes.sort(key=lambda dish: dish.eta_minutes)
            if filters.sort == "price":
                good_dishes.sort(key=lambda dish: dish.price)
            result = RestaurantResult(
                restaurant=restaurant_output(restaurant, road_km),
                matching_dishes=len(good_dishes),
                lowest_price=min(dish.price for dish in good_dishes),
                fastest_eta_minutes=min(dish.eta_minutes for dish in good_dishes),
                top_dishes=good_dishes[:TOP_DISHES],
            )
            results.append(result)

    results.sort(key=lambda result: result.restaurant.rating, reverse=True)
    # A second sort keeps the best rated first among equal times, prices or distances.
    if filters.sort == "time":
        results.sort(key=lambda result: result.fastest_eta_minutes)
    if filters.sort == "price":
        results.sort(key=lambda result: result.lowest_price)
    if filters.sort == "distance":
        results.sort(key=lambda result: result.restaurant.distance_km)
    if first_restaurant_id:  # False comes before True
        results.sort(key=lambda result: result.restaurant.id != first_restaurant_id)

    message = None
    if not results:
        closed = None
        if filters.query:
            closed_names = await catalog_cache.get_closed_names(session, profile.city)
            closed = find_closed_restaurant(closed_names, filters.query)
        if closed:
            message = f"{closed} is closed right now. Choose another restaurant."
        elif not is_sold:
            wanted = query or dish_name or filters.cuisine
            message = (
                f'Nobody in {profile.city} sells "{wanted}", at any price or time. '
                "No restaurant there has this name either."
            )
        elif not suits_user:
            message = (
                f"This is sold in {profile.city}, but it doesn't suit your diet or "
                f"allergies: {', '.join(sorted(blocked_reasons))}."
            )
        elif too_slow:
            message = (
                "Nothing can arrive in that time. "
                f"The fastest match takes {min(too_slow)} minutes."
            )
        else:
            message = "This is sold here and suits you, but not within these filters."
        if not restaurants:
            message = (
                f"Your saved location is too far from our restaurants in {profile.city}. "
                "Check the location in your profile."
            )

    logger.info("Search: user %s, %d restaurants found", profile.user_id, len(results))
    return SearchOutput(
        city=profile.city,
        eta_is_approximate=not eta_service.has_exact_location(profile),
        total_restaurants=len(results),
        restaurants=results[offset : offset + filters.limit],
        message=message,
        corrected_query=query if query != typed else None,
    )


def remove_punctuation(text: str) -> str:
    """ "Masala-Dosa!" -> "masala dosa". Text with only punctuation stays as it is."""
    words = text.lower().translate(PUNCTUATION_TO_SPACES).split()
    return " ".join(words) or text.strip()


def correct_spelling(query: str, restaurants: list[Restaurant], dishes: list[Dish]) -> str:
    """Change each unknown word to the most similar word of a dish name, if there is one."""
    dish_names = " ".join(dish.name for dish in dishes)
    dish_words = sorted(set(remove_punctuation(dish_names).split()))
    known_text = f"{dish_names} {' '.join(KINDS_OF_FOOD)}".lower()
    for restaurant in restaurants:
        known_text += f" {restaurant.name} {restaurant.cuisine}".lower()

    words = []
    for word in query.split():
        similar = get_close_matches(word, dish_words, n=1, cutoff=SIMILAR_ENOUGH)
        if word not in known_text and similar:
            word = similar[0]
        words.append(word)
    return " ".join(words)


def has_every_word(text: str, words: str) -> bool:
    """So "chicken biryani" finds "Hyderabadi Chicken Biryani"."""
    return all(word in text.lower() for word in words.lower().split())


def matches_words(restaurant: Restaurant, dish: Dish, query: str) -> bool:
    """Does the query mean this food, this restaurant, or this food from this restaurant?

    "chicken biryani" must not find Butter Chicken from a restaurant called Biryani Hub, so
    the two are only mixed if the query has the restaurant's name, such as "biryani hub".
    """
    food = f"{dish.name} {restaurant.cuisine} {get_kinds_of_food(dish)}"
    if has_every_word(food, query) or has_every_word(restaurant.name, query):
        return True  # no words = every dish matches
    name_without_number = restaurant.name.rsplit(" ", maxsplit=1)[0]
    if name_without_number.lower() not in query.lower():
        return False
    return has_every_word(f"{food} {restaurant.name}", query)


def get_kinds_of_food(dish: Dish) -> str:
    """ "Medu Vada (Large)" -> "snacks starters breakfast"."""
    name = dish.name.split(" (")[0]
    return " ".join(kind for kind, names in KINDS_OF_FOOD.items() if name in names)


def matches_filters(restaurant: Restaurant, dish: Dish, filters: SearchFilters) -> bool:
    """Check every filter except the words, the cuisine and the delivery time."""
    if filters.veg_only and dish.veg_type != "veg":
        return False
    if filters.max_price is not None and dish.price > filters.max_price:
        return False
    if filters.min_rating is not None and float(restaurant.rating) < filters.min_rating:
        return False
    if filters.min_spice is not None and dish.spice_level < filters.min_spice:
        return False
    if filters.max_spice is not None and dish.spice_level > filters.max_spice:
        return False
    return True


def find_closed_restaurant(closed_names: list[str], query: str) -> str | None:
    """Return the closed restaurant that the user named, if any.

    "Urban Junction 52", "dosa urban junction 52" and "urban junction" all mean
    Urban Junction 52. A single word such as "dosa" is a dish, not a restaurant.
    """
    for name in closed_names:
        name_without_number = name.rsplit(" ", maxsplit=1)[0]
        if has_every_word(query, name):
            return name
        if query.lower().strip() == name_without_number.lower():
            return name
    return None


# ---------- Start page ----------


async def get_choices(session: AsyncSession, profile: Profile) -> ChoicesOutput:
    """List the dishes and cuisines that fit the user's diet and allergies."""
    restaurants, all_dishes = await catalog_cache.get_city(session, profile.city)
    cuisines = {restaurant.id: restaurant.cuisine for restaurant in restaurants}
    chat_allergens = await get_chat_allergens(session, profile)

    dish_names = set()
    good_cuisines = set()
    for dish in all_dishes:
        if safety_service.get_blocked_reasons(dish, profile, chat_allergens):
            continue
        dish_names.add(dish.name.split(" (")[0])  # "Masala Dosa (Large)" -> "Masala Dosa"
        good_cuisines.add(cuisines[dish.restaurant_id])
    return ChoicesOutput(dishes=sorted(dish_names), cuisines=sorted(good_cuisines))


# ---------- Menu ----------


async def get_menu(
    session: AsyncSession, profile: Profile, restaurant_id: str
) -> MenuOutput:
    """Return every dish. Unsafe ones are marked, with the reason.

    If the restaurant is too far away, `message` says so. Its dishes can still be put
    in the cart, but the preview and the order are refused.
    """
    found, all_dishes = await catalog_cache.get_restaurant(session, restaurant_id.upper())
    if not found:
        raise AppError(404, "RESTAURANT_NOT_FOUND", "There is no restaurant with this id.")
    restaurant = found[0]

    restaurant_problems = get_restaurant_problems(restaurant)
    chat_allergens = await get_chat_allergens(session, profile)
    road_km = eta_service.get_road_km(restaurant, profile)
    dishes = []
    for dish in all_dishes:
        reasons = safety_service.get_blocked_reasons(dish, profile, chat_allergens)
        reasons = reasons + restaurant_problems
        eta = eta_service.get_eta_minutes(dish.prep_minutes, road_km)
        dishes.append(dish_output(dish, eta, reasons))

    logger.info("Menu: user %s, restaurant %s", profile.user_id, restaurant.id)
    return MenuOutput(
        restaurant=restaurant_output(restaurant, road_km),
        eta_is_approximate=not eta_service.has_exact_location(profile),
        message=eta_service.get_too_far_reason(restaurant, profile),
        dishes=dishes,
    )


# ---------- Shared ----------


async def get_chat_allergens(session: AsyncSession, profile: Profile) -> list[str]:
    """Return the allergies the user mentioned in the chat. They are saved on the cart."""
    if profile.user_id is None:
        return []  # a guest has no cart
    query = select(Cart.extra_allergens).where(
        Cart.user_id == profile.user_id, Cart.status == "active"
    )
    return await session.scalar(query) or []  # no cart yet means none


def get_restaurant_problems(restaurant: Restaurant) -> list[str]:
    """Return why nobody can order from this restaurant right now."""
    if not restaurant.is_open:
        return ["The restaurant is closed"]
    return []


def is_within_hours(open_hours: str, now: time) -> bool:
    """open_hours looks like "10:00-23:00", or "18:00-02:00" when it passes midnight."""
    parts = open_hours.split("-")
    opens = time.fromisoformat(parts[0])
    closes = time.fromisoformat(parts[1])
    if opens < closes:
        return opens <= now < closes
    # It passes midnight, so it is open late at night or early in the morning.
    return now >= opens or now < closes


def restaurant_output(restaurant: Restaurant, road_km: float) -> RestaurantOutput:
    time_now = datetime.now(INDIA_TIME).time()
    return RestaurantOutput(
        id=restaurant.id,
        name=restaurant.name,
        city=restaurant.city,
        cuisine=restaurant.cuisine,
        rating=float(restaurant.rating),
        price_band=restaurant.price_band,
        distance_km=round(road_km, 1),
        open_hours=restaurant.open_hours,
        is_open=restaurant.is_open,
        within_open_hours=is_within_hours(restaurant.open_hours, time_now),
    )


def dish_output(dish: Dish, eta_minutes: int, blocked_reasons: list[str]) -> DishOutput:
    return DishOutput(
        id=dish.id,
        name=dish.name,
        price=dish.price,
        veg_type=dish.veg_type,
        jain_friendly=dish.jain_friendly,
        spice_level=dish.spice_level,
        allergens=dish.allergens,
        rating=float(dish.rating),
        eta_minutes=eta_minutes,
        can_add=len(blocked_reasons) == 0,
        blocked_reasons=blocked_reasons,
    )
