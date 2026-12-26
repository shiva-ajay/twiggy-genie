from typing import Annotated

from fastapi import APIRouter, Path, Query

from app.api.deps import CurrentUser, Session
from app.schemas.catalog import ChoicesOutput, ListFilters, MenuOutput, SearchOutput
from app.services import catalog_service, user_service

router = APIRouter(prefix="/api/restaurants", tags=["restaurants"])


@router.get("")
async def search_restaurants(
    filters: Annotated[ListFilters, Query()], user: CurrentUser, session: Session
) -> SearchOutput:
    """Find open restaurants in the user's city with dishes that are safe for them."""
    profile = await user_service.get_profile(session, user)
    return await catalog_service.search_restaurants(
        session,
        profile,
        filters,
        dish_name=filters.dish,
        sort=filters.sort,
        offset=filters.offset,
    )


@router.get("/choices")
async def get_choices(user: CurrentUser, session: Session) -> ChoicesOutput:
    """List the dishes and cuisines that this user can eat in their city."""
    profile = await user_service.get_profile(session, user)
    return await catalog_service.get_choices(session, profile)


@router.get("/{restaurant_id}/menu")
async def get_menu(
    restaurant_id: Annotated[str, Path(pattern=r"^[Rr][0-9]+$", max_length=10)],
    user: CurrentUser,
    session: Session,
) -> MenuOutput:
    """List a restaurant's dishes and say which ones this user can't have."""
    profile = await user_service.get_profile(session, user)
    return await catalog_service.get_menu(session, profile, restaurant_id)
