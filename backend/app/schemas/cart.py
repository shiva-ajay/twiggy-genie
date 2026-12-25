"""What the cart endpoints accept and return."""

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.user import Allergen, tidy_word

MAX_QUANTITY = 50


class CartItemInput(BaseModel):
    """Add a dish, change its quantity, or remove it.

    Add one more:   {"dish_id": "D0001"}
    Make it two:    {"dish_id": "D0001", "mode": "set", "quantity": 2}
    Remove it:      {"dish_id": "D0001", "mode": "set", "quantity": 0}
    """

    model_config = ConfigDict(extra="forbid")  # a misspelt field is an error

    dish_id: str = Field(pattern=r"^[Dd][0-9]+$", max_length=10)
    quantity: int = Field(default=1, ge=0, le=MAX_QUANTITY)
    mode: Literal["add", "set"] = "add"
    replace_cart: bool = Field(
        default=False, description="Empty the cart if it is from another restaurant"
    )
    exclude_allergens: list[Allergen] = Field(
        default=[], description="Remembered for this cart, on top of the profile's"
    )

    @field_validator("exclude_allergens", mode="before")
    @classmethod
    def tidy_allergens(cls, value: Any) -> Any:
        return [tidy_word(item) for item in value] if isinstance(value, list) else value

    @model_validator(mode="after")
    def add_needs_a_quantity(self) -> "CartItemInput":
        if self.mode == "add" and self.quantity == 0:
            raise ValueError('To remove a dish, send mode "set" with quantity 0.')
        return self


class CartItemOutput(BaseModel):
    dish_id: str
    name: str
    quantity: int
    unit_price: int
    line_total: int


class CartOutput(BaseModel):
    restaurant_id: str | None
    restaurant_name: str | None
    items: list[CartItemOutput]
    total: int  # whole rupees
    eta_minutes: int | None  # None = the cart is empty
    eta_is_approximate: bool
    extra_allergens: list[str]
    problems: list[str]  # must be fixed before ordering
    warnings: list[str]  # good to know, but the order is still allowed
