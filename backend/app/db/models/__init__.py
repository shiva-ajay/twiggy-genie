"""All tables. Importing this package registers every one with Base.metadata."""

from app.db.models.base import Base
from app.db.models.catalog import Dish, Restaurant
from app.db.models.chat import Conversation, Message
from app.db.models.order import Cart, CartItem, Confirmation, Order, OrderItem
from app.db.models.user import Profile, User

__all__ = [
    "Base",
    "Cart",
    "CartItem",
    "Confirmation",
    "Conversation",
    "Dish",
    "Message",
    "Order",
    "OrderItem",
    "Profile",
    "Restaurant",
    "User",
]
