"""Delivery time = time to cook + time to travel."""

import math

from app.core.config import get_settings
from app.db.models import Profile, Restaurant

EARTH_RADIUS_KM = 6371
# Our cities are at most 27 km across by road, so this never blocks a normal order.
MAX_DELIVERY_KM = 40

# Used when a profile has no exact location, as with test users.
# Each one is the average position of that city's restaurants.
CITY_CENTERS = {
    "Bengaluru": (12.9680, 77.5871),
    "Chennai": (13.0689, 80.2747),
    "Delhi": (28.6225, 77.2146),
    "Hyderabad": (17.3892, 78.4804),
    "Mumbai": (19.0590, 72.8782),
    "Pune": (18.5116, 73.8745),
}


def has_exact_location(profile: Profile) -> bool:
    return profile.lat is not None and profile.lng is not None


def get_location(profile: Profile) -> tuple[float, float]:
    if has_exact_location(profile):
        return profile.lat, profile.lng
    return CITY_CENTERS[profile.city]


def straight_line_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Distance between two points on the Earth.

    This is the haversine formula, the standard way to measure distance on a globe.
    """
    lat_part = math.sin(math.radians(lat2 - lat1) / 2) ** 2
    lng_part = math.sin(math.radians(lng2 - lng1) / 2) ** 2
    a = lat_part + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * lng_part
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(a))


def get_road_km(restaurant: Restaurant, profile: Profile) -> float:
    """Roads aren't straight, so we add 30% to the straight-line distance."""
    lat, lng = get_location(profile)
    distance = straight_line_km(restaurant.lat, restaurant.lng, lat, lng)
    return distance * get_settings().road_factor


def get_too_far_reason(restaurant: Restaurant, profile: Profile) -> str | None:
    """Say why the restaurant can't deliver to this user, or None if it can.

    The city alone isn't enough: the saved map location can be somewhere else.
    """
    if restaurant.city != profile.city:
        return (
            f"{restaurant.name} is in {restaurant.city} and doesn't deliver to "
            f"{profile.city}. Choose a restaurant in {profile.city} instead."
        )
    if get_road_km(restaurant, profile) > MAX_DELIVERY_KM:
        return (
            f"{restaurant.name} is too far from your saved location to deliver. "
            "Check the location in your profile."
        )
    return None


def get_eta_minutes(prep_minutes: int, road_km: float) -> int:
    """Rounded up, so we never promise food earlier than we expect it."""
    travel_minutes = road_km / get_settings().travel_speed_kmph * 60
    return math.ceil(prep_minutes + travel_minutes)
