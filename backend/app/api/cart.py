from fastapi import APIRouter

from app.api.deps import CurrentUser, Session
from app.schemas.cart import CartItemInput, CartOutput
from app.schemas.user import Allergen
from app.services import cart_service, user_service

router = APIRouter(prefix="/api/cart", tags=["cart"])


@router.get("")
async def view_cart(user: CurrentUser, session: Session) -> CartOutput:
    profile = await user_service.get_profile(session, user)
    return await cart_service.view_cart(session, profile)


@router.post("/items")
async def change_cart(
    data: CartItemInput, user: CurrentUser, session: Session
) -> CartOutput:
    """Add a dish, change its quantity, or remove it. Returns the updated cart."""
    profile = await user_service.get_profile(session, user)
    return await cart_service.change_cart(session, profile, data)


@router.delete("/allergens/{allergen}")
async def forget_allergen(
    allergen: Allergen, user: CurrentUser, session: Session
) -> CartOutput:
    """Stop avoiding an allergen that was mentioned in the chat. Returns the updated cart."""
    profile = await user_service.get_profile(session, user)
    return await cart_service.forget_allergen(session, profile, allergen)
