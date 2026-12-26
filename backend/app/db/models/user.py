"""Users and their food profiles."""

import uuid

from sqlalchemy import ARRAY, CheckConstraint, ForeignKey, Index, Text, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.models.base import DIETS, GENDERS, Base, CreatedAt, one_of, only_known_allergens


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        # Test users have no login; everyone else needs an email and password.
        CheckConstraint(
            "is_eval OR (email IS NOT NULL AND password_hash IS NOT NULL)",
            name="login_required",
        ),
        # A@x.com and a@x.com are the same account.
        Index("uq_users_email_lower", func.lower(text("email")), unique=True),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True, server_default=func.gen_random_uuid()
    )
    email: Mapped[str | None] = mapped_column(Text)
    password_hash: Mapped[str | None] = mapped_column(Text)
    is_eval: Mapped[bool] = mapped_column(server_default=text("false"))
    created_at: Mapped[CreatedAt]


class Profile(Base):
    __tablename__ = "profiles"
    __table_args__ = (
        CheckConstraint(one_of("diet", DIETS), name="diet_valid"),
        CheckConstraint(one_of("gender", GENDERS), name="gender_valid"),
        CheckConstraint(only_known_allergens("allergens"), name="allergens_known"),
        CheckConstraint("default_budget > 0", name="default_budget_positive"),
        CheckConstraint("lat BETWEEN -90 AND 90", name="lat_range"),
        CheckConstraint("lng BETWEEN -180 AND 180", name="lng_range"),
        CheckConstraint("(lat IS NULL) = (lng IS NULL)", name="lat_lng_together"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    # Personal details. The phone and address are never sent to the AI model.
    name: Mapped[str | None] = mapped_column(Text)
    phone: Mapped[str | None] = mapped_column(Text)  # 10 digits, without +91
    gender: Mapped[str | None] = mapped_column(Text)  # empty = prefers not to say
    avatar: Mapped[str | None] = mapped_column(Text)  # the name of a picture
    address: Mapped[str | None] = mapped_column(Text)
    city: Mapped[str] = mapped_column(Text)
    lat: Mapped[float | None]  # empty = use the city's default location
    lng: Mapped[float | None]
    diet: Mapped[str] = mapped_column(Text)
    allergens: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default=text("'{}'"))
    default_budget: Mapped[int | None]  # whole rupees
