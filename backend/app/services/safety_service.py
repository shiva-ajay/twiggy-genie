"""Decides whether a dish is safe for a user.

Search, menus, the cart and orders must all use these functions,
so the allergy and diet rules exist in only one place.
"""

from app.db.models import Dish, Profile

# Which dishes each diet allows. Jain has one more rule, checked below.
ALLOWED_VEG_TYPES = {
    "veg": ["veg"],
    "jain": ["veg"],
    "eggetarian": ["veg", "egg"],
    "nonveg": ["veg", "egg", "nonveg"],
}


def get_allergy_reasons(
    dish: Dish, profile: Profile, extra_allergens: list[str]
) -> list[str]:
    """extra_allergens can only add to the profile's allergens, never remove one."""
    user_allergens = profile.allergens + extra_allergens
    reasons = []
    for allergen in dish.allergens:
        if allergen in user_allergens:
            reasons.append(f"Contains {allergen}")
    return reasons


def get_diet_reasons(dish: Dish, profile: Profile) -> list[str]:
    if dish.veg_type not in ALLOWED_VEG_TYPES[profile.diet]:
        return [f"Not allowed in a {profile.diet} diet"]
    if profile.diet == "jain" and not dish.jain_friendly:
        return ["Not Jain-friendly"]
    return []


def get_blocked_reasons(
    dish: Dish, profile: Profile, extra_allergens: list[str]
) -> list[str]:
    """Return why this user can't have this dish. An empty list means it is safe."""
    allergy_reasons = get_allergy_reasons(dish, profile, extra_allergens)
    return allergy_reasons + get_diet_reasons(dish, profile)
