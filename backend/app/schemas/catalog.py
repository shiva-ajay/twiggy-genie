"""What the restaurant endpoints accept and return.

Restaurant descriptions are left out on purpose: some of them contain hidden
instructions that try to trick an AI assistant.
"""

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.user import Allergen, tidy_word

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


class SearchFilters(BaseModel):
    """Every filter is optional. The user's city, diet and allergens always apply."""

    # A misspelt filter is an error. Ignoring it would give wrong results.
    model_config = ConfigDict(extra="forbid")

    query: str | None = Field(
        default=None, max_length=100, description="Words in the dish or restaurant name"
    )
    cuisine: Cuisine | None = None
    veg_only: bool = False
    max_price: int | None = Field(default=None, gt=0, description="Rupees, per dish")
    min_rating: float | None = Field(
        default=None, ge=0, le=5, description="Restaurant rating"
    )
    min_spice: int | None = Field(default=None, ge=0, le=5, description="3 or more is spicy")
    max_spice: int | None = Field(default=None, ge=0, le=5)
    max_eta_minutes: int | None = Field(default=None, gt=0)
    exclude_allergens: list[Allergen] = Field(
        default=[], description="Avoid these as well as the profile's allergens"
    )
    limit: int = Field(default=10, ge=1, le=20, description="Most restaurants to return")

    @field_validator("cuisine", mode="before")
    @classmethod
    def tidy_cuisine(cls, value: Any) -> Any:
        return value.strip().title() if isinstance(value, str) else value

    @field_validator("exclude_allergens", mode="before")
    @classmethod
    def tidy_allergens(cls, value: Any) -> Any:
        return [tidy_word(item) for item in value] if isinstance(value, list) else value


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
    top_dishes: list[DishOutput]


class SearchOutput(BaseModel):
    city: str
    eta_is_approximate: bool  # True = the profile has no exact location
    total_restaurants: int
    restaurants: list[RestaurantResult]
    message: str | None  # says why, when nothing matched


class MenuOutput(BaseModel):
    restaurant: RestaurantOutput
    eta_is_approximate: bool
    dishes: list[DishOutput]
