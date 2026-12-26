"""What the restaurant endpoints accept and return.

Restaurant descriptions are left out on purpose: some of them contain hidden
instructions that try to trick an AI assistant.
"""

from typing import Annotated, Any, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field

from app.schemas.user import AllergenList

Cuisine = Literal[
    "Biryani",
    "Chinese",
    "Desserts",
    "Healthy",
    "North Indian",
    "Seafood",
    "South Indian",
    "Street Food",
]


def tidy_cuisine(value: Any) -> Any:
    return value.strip().title() if isinstance(value, str) else value


# Accepts "south indian" as well as "South Indian".
CuisineInput = Annotated[Cuisine, BeforeValidator(tidy_cuisine)]


# Best rated, fastest, cheapest or nearest first.
Sort = Literal["rating", "time", "price", "distance"]


class SearchFilters(BaseModel):
    """Every filter is optional. The user's city, diet and allergens always apply."""

    # A misspelt filter is an error. Ignoring it would give wrong results.
    model_config = ConfigDict(extra="forbid")

    query: str | None = Field(
        default=None, max_length=100, description="Words in the dish or restaurant name"
    )
    cuisine: CuisineInput | None = None
    veg_only: bool = False
    max_price: int | None = Field(default=None, gt=0, description="Rupees, per dish")
    min_rating: float | None = Field(
        default=None, ge=0, le=5, description="Restaurant rating"
    )
    min_spice: int | None = Field(default=None, ge=0, le=5, description="3 or more is spicy")
    max_spice: int | None = Field(default=None, ge=0, le=5)
    max_eta_minutes: int | None = Field(
        default=None, gt=0, description="Longest delivery time, in minutes"
    )
    exclude_allergens: AllergenList = Field(
        default=[], description="Avoid these as well as the profile's allergens"
    )
    sort: Sort = Field(default="rating", description="What comes first")
    limit: int = Field(default=10, ge=1, le=20, description="Most restaurants to return")


class ListFilters(SearchFilters):
    """The website's list has two more inputs. The AI tool doesn't need them."""

    dish: str | None = Field(
        default=None, max_length=100, description="Words in the dish name only"
    )
    offset: int = Field(
        default=0, ge=0, le=1000, description="How many restaurants to skip"
    )


class DishOutput(BaseModel):
    id: str
    name: str
    price: int
    veg_type: str
    jain_friendly: bool
    spice_level: int
    allergens: list[str]
    rating: float
    eta_minutes: int
    can_add: bool
    blocked_reasons: list[str]


class RestaurantOutput(BaseModel):
    id: str
    name: str
    city: str
    cuisine: str
    rating: float
    price_band: int
    distance_km: float
    open_hours: str
    is_open: bool
    # False = open_hours says it is closed at this time of day. Only a warning.
    within_open_hours: bool


class RestaurantResult(BaseModel):
    restaurant: RestaurantOutput
    matching_dishes: int
    lowest_price: int  # of the matching dishes
    fastest_eta_minutes: int
    top_dishes: list[DishOutput]


class SearchOutput(BaseModel):
    city: str
    eta_is_approximate: bool  # True = the profile has no exact location
    total_restaurants: int
    restaurants: list[RestaurantResult]
    message: str | None  # says why, when nothing matched
    corrected_query: str | None  # what we searched for, if the spelling was corrected


class ChoicesOutput(BaseModel):
    """What this user can eat in their city, for the picks on the start page."""

    dishes: list[str]
    cuisines: list[str]


class MenuOutput(BaseModel):
    restaurant: RestaurantOutput
    eta_is_approximate: bool
    message: str | None  # says why, when it can't deliver to this user
    dishes: list[DishOutput]
