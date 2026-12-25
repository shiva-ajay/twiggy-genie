from fastapi import APIRouter

from app.api.deps import CurrentUser, Session
from app.schemas.user import ProfileInput, ProfileOutput
from app.services import user_service

router = APIRouter(prefix="/api/profile", tags=["accounts"])


@router.get("")
async def read_profile(user: CurrentUser, session: Session) -> ProfileOutput:
    profile = await user_service.get_profile(session, user)
    return ProfileOutput.model_validate(profile)


@router.put("")
async def replace_profile(
    data: ProfileInput, user: CurrentUser, session: Session
) -> ProfileOutput:
    profile = await user_service.update_profile(session, user, data)
    return ProfileOutput.model_validate(profile)
