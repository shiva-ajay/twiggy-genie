import uuid

from fastapi import APIRouter

from app.api.deps import CurrentUser, Session
from app.schemas.order import OrderOutput, OrderSummary, PlaceOrderInput, PreviewOutput
from app.services import order_service, user_service

router = APIRouter(prefix="/api/orders", tags=["orders"])


@router.post("/preview")
async def preview_order(user: CurrentUser, session: Session) -> PreviewOutput:
    """Show the final order and return the confirmation id needed to place it."""
    profile = await user_service.get_profile(session, user)
    return await order_service.preview_order(session, profile)


@router.post("", status_code=201)
async def place_order(
    data: PlaceOrderInput, user: CurrentUser, session: Session
) -> OrderOutput:
    """Place the previewed order. Each confirmation id works only once."""
    profile = await user_service.get_profile(session, user)
    return await order_service.place_order(session, profile, data)


@router.get("")
async def list_orders(user: CurrentUser, session: Session) -> list[OrderSummary]:
    """The user's latest orders, newest first."""
    profile = await user_service.get_profile(session, user)
    return await order_service.list_orders(session, profile)


@router.get("/{order_id}")
async def track_order(
    order_id: uuid.UUID, user: CurrentUser, session: Session
) -> OrderOutput:
    profile = await user_service.get_profile(session, user)
    return await order_service.track_order(session, profile, order_id)


@router.post("/{order_id}/cancel")
async def cancel_order(
    order_id: uuid.UUID, user: CurrentUser, session: Session
) -> OrderOutput:
    """Cancel the order. Possible until the food leaves the restaurant."""
    profile = await user_service.get_profile(session, user)
    return await order_service.cancel_order(session, profile, order_id)
