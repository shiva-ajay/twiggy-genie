"""Decides whether a dish is safe for a user.

Search, menus, the cart and orders must all use this one function,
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


def get_blocked_reasons(
    dish: Dish, profile: Profile, extra_allergens: list[str] | None = None
) -> list[str]:
    """Return why this user can't have this dish. An empty list means it is safe.

    extra_allergens can only add to the profile's allergens, never remove one.
    """
    reasons = []

    user_allergens = profile.allergens + (extra_allergens or [])
    for allergen in dish.allergens:
        if allergen in user_allergens:
            reasons.append(f"Contains {allergen}")

    if dish.veg_type not in ALLOWED_VEG_TYPES[profile.diet]:
        reasons.append(f"Not allowed in a {profile.diet} diet")
    elif profile.diet == "jain" and not dish.jain_friendly:
        reasons.append("Not Jain-friendly")

    return reasons
