"""What the order endpoints accept and return."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.cart import CartItemOutput, CartOutput

# Extra things the user must agree to before some orders are placed.
Acknowledgement = Literal["high_value", "over_budget"]

OrderStatus = Literal[
    "PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"
]


class PreviewOutput(BaseModel):
    confirmation_id: str  # send this to place the order
    expires_at: datetime
    cart: CartOutput
    address: str | None
    address_note: str | None  # what happens when no address is saved
    required_acknowledgements: list[Acknowledgement]


class PlaceOrderInput(BaseModel):
    model_config = ConfigDict(extra="forbid")  # a misspelt field is an error

    confirmation_id: str = Field(pattern=r"^[A-Za-z0-9_-]+$", max_length=100)
    acknowledgements: list[Acknowledgement] = Field(
        default=[], description="Only what the user has agreed to, from the preview"
    )


class OrderSummary(BaseModel):
    """One order in the user's list of orders."""

    id: uuid.UUID
    status: OrderStatus
    restaurant_name: str
    city: str
    items: list[CartItemOutput]
    total: int  # whole rupees
    address: str | None
    placed_at: datetime
    minutes_left: int  # 0 once delivered or cancelled
    seconds_left: int  # the same, for the countdown
    clock_speed: float  # how many seconds pass in the simulation for each real one


class OrderOutput(BaseModel):
    id: uuid.UUID
    status: OrderStatus
    restaurant_id: str
    restaurant_name: str
    items: list[CartItemOutput]
    total: int  # whole rupees
    address: str | None
    placed_at: datetime
    eta_minutes: int  # total delivery time
    minutes_left: int  # 0 once delivered or cancelled
    can_cancel: bool
