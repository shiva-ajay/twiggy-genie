"""Shared pieces for all table definitions."""

from datetime import datetime
from typing import Annotated

from sqlalchemy import DateTime, MetaData, func
from sqlalchemy.orm import DeclarativeBase, mapped_column

DIETS = ("veg", "jain", "eggetarian", "nonveg")
GENDERS = ("female", "male")
VEG_TYPES = ("veg", "egg", "nonveg")
ALLERGENS = ("dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish")


class Base(DeclarativeBase):
    # Fixed naming rules, so migrations can refer to constraints by name.
    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(table_name)s_%(column_0_N_name)s",
            "uq": "uq_%(table_name)s_%(column_0_N_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "fk": "fk_%(table_name)s_%(column_0_name)s",
            "pk": "pk_%(table_name)s",
        }
    )


CreatedAt = Annotated[
    datetime, mapped_column(DateTime(timezone=True), server_default=func.now())
]


def one_of(column: str, values: tuple[str, ...]) -> str:
    """SQL check: the column holds one of these values."""
    return f"{column} IN ({', '.join(f"'{value}'" for value in values)})"


def only_known_allergens(column: str) -> str:
    """SQL check: the list has no misspelt or unknown allergen."""
    return f"{column} <@ ARRAY[{', '.join(f"'{value}'" for value in ALLERGENS)}]::text[]"
