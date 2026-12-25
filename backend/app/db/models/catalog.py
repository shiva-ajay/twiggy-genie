"""Restaurants and dishes. Loaded from dataset/ and read-only afterwards."""

from decimal import Decimal

from sqlalchemy import ARRAY, CheckConstraint, ForeignKey, Numeric, SmallInteger, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.models.base import VEG_TYPES, Base, one_of, only_known_allergens


class Restaurant(Base):
    __tablename__ = "restaurants"
    __table_args__ = (
        CheckConstraint("lat BETWEEN -90 AND 90", name="lat_range"),
        CheckConstraint("lng BETWEEN -180 AND 180", name="lng_range"),
        CheckConstraint("rating BETWEEN 0 AND 5", name="rating_range"),
        CheckConstraint("price_band BETWEEN 1 AND 4", name="price_band_range"),
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)  # R001 to R120
    name: Mapped[str] = mapped_column(Text)
    city: Mapped[str] = mapped_column(Text, index=True)
    cuisine: Mapped[str] = mapped_column(Text)
    # Untrusted: some rows contain prompt injections. Never send this to the model.
    description: Mapped[str] = mapped_column(Text)
    lat: Mapped[float]
    lng: Mapped[float]
    rating: Mapped[Decimal] = mapped_column(Numeric(2, 1))
    open_hours: Mapped[str] = mapped_column(Text)  # "10:00-23:00", may cross midnight
    is_open: Mapped[bool]
    price_band: Mapped[int] = mapped_column(SmallInteger)


class Dish(Base):
    __tablename__ = "dishes"
    __table_args__ = (
        CheckConstraint(one_of("veg_type", VEG_TYPES), name="veg_type_valid"),
        CheckConstraint(only_known_allergens("allergens"), name="allergens_known"),
        CheckConstraint("spice_level BETWEEN 0 AND 5", name="spice_level_range"),
        CheckConstraint("rating BETWEEN 0 AND 5", name="rating_range"),
        CheckConstraint("price > 0", name="price_positive"),
        CheckConstraint("prep_minutes > 0", name="prep_minutes_positive"),
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)  # D0001 to D3000
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    name: Mapped[str] = mapped_column(Text)
    veg_type: Mapped[str] = mapped_column(Text)
    jain_friendly: Mapped[bool]
    spice_level: Mapped[int] = mapped_column(SmallInteger)
    allergens: Mapped[list[str]] = mapped_column(ARRAY(Text))
    price: Mapped[int]  # whole rupees
    prep_minutes: Mapped[int] = mapped_column(SmallInteger)
    rating: Mapped[Decimal] = mapped_column(Numeric(2, 1))
