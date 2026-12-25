"""What the account endpoints accept and return.

Pydantic checks every request against these classes before our code runs.
"""

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    SecretStr,
    field_validator,
    model_validator,
)

City = Literal["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"]
Diet = Literal["veg", "jain", "eggetarian", "nonveg"]
Allergen = Literal["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"]

MAX_BUDGET = 1_000_000  # rupees


def tidy_word(value: Any) -> Any:
    """Turn "Tree nut" into "tree_nut"."""
    if isinstance(value, str):
        return value.strip().lower().replace(" ", "_").replace("-", "_")
    return value


# ---------- Requests ----------


class FoodPreferences(BaseModel):
    """All three are required, so allergies can't be left out by accident.

    An unknown allergen is an error. Ignoring it would be dangerous.
    """

    city: City
    diet: Diet
    allergens: list[Allergen]

    # mode="before" runs before the value is checked against the allowed list.
    @field_validator("city", mode="before")
    @classmethod
    def tidy_city(cls, value: Any) -> Any:
        return value.strip().title() if isinstance(value, str) else value

    @field_validator("diet", mode="before")
    @classmethod
    def tidy_diet(cls, value: Any) -> Any:
        return tidy_word(value)

    @field_validator("allergens", mode="before")
    @classmethod
    def tidy_allergens(cls, value: Any) -> Any:
        return [tidy_word(item) for item in value] if isinstance(value, list) else value

    @field_validator("allergens")
    @classmethod
    def remove_duplicates(cls, value: list[Allergen]) -> list[Allergen]:
        return sorted(set(value))


class ProfileInput(FoodPreferences):
    model_config = ConfigDict(str_strip_whitespace=True)

    # The pattern refuses the zero character, which Postgres can't store.
    address: str | None = Field(
        default=None, min_length=1, max_length=500, pattern=r"^[^\x00]*$"
    )
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)
    default_budget: int | None = Field(default=None, gt=0, le=MAX_BUDGET)

    @model_validator(mode="after")
    def location_is_complete(self) -> "ProfileInput":
        if (self.lat is None) != (self.lng is None):
            raise ValueError("Send both lat and lng, or neither.")
        return self


class LoginInput(BaseModel):
    email: EmailStr
    password: SecretStr = Field(max_length=128)  # SecretStr stays hidden in logs

    @field_validator("email")
    @classmethod
    def lowercase_email(cls, email: str) -> str:
        return email.lower()

    @field_validator("password")
    @classmethod
    def password_is_normal_text(cls, password: SecretStr) -> SecretStr:
        try:
            password.get_secret_value().encode()
        except UnicodeEncodeError:
            raise ValueError("The password has characters that can't be used.") from None
        return password


class SignupInput(LoginInput):
    """Same as login, plus a minimum password length and a profile."""

    password: SecretStr = Field(min_length=8, max_length=128)
    profile: ProfileInput


class EvalTokenInput(FoodPreferences):
    """Fixed by the brief. The sample intents leave out the budget."""

    budget: int | None = Field(default=None, gt=0, le=MAX_BUDGET)


# ---------- Replies ----------


class ProfileOutput(BaseModel):
    model_config = ConfigDict(from_attributes=True)  # can be read from a database row

    city: str
    diet: str
    allergens: list[str]
    address: str | None
    lat: float | None
    lng: float | None
    default_budget: int | None


class TokenOutput(BaseModel):
    token: str
    token_type: Literal["bearer"] = "bearer"
    expires_at: datetime


class AccountOutput(TokenOutput):
    """The reply to signup and login."""

    user_id: uuid.UUID
    email: str
    profile: ProfileOutput


class EvalTokenOutput(BaseModel):
    token: str
