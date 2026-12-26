import logging

from fastapi import APIRouter, Depends

from app.api.deps import CurrentUser, Session, limit_login
from app.core.config import get_settings
from app.core.errors import AppError
from app.db.models import User
from app.schemas.user import (
    AccountOutput,
    LoginInput,
    ProfileOutput,
    SignupInput,
    TokenOutput,
)
from app.services import user_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/auth", tags=["accounts"])


async def account_reply(session: Session, user: User) -> AccountOutput:
    """Signup and login both return a token and the user's details."""
    token = user_service.make_token(user, days=get_settings().access_token_days)
    profile = await user_service.get_profile(session, user)
    return AccountOutput(
        token=token.token,
        expires_at=token.expires_at,
        user_id=user.id,
        email=user.email,
        profile=ProfileOutput.model_validate(profile),
    )


def check_signup_open() -> None:
    """The live site has only the accounts we made, so signup is closed there."""
    if not get_settings().signup_open:
        logger.warning("Signup refused: signup is closed")
        raise AppError(403, "SIGNUP_CLOSED", "New accounts can't be created on this site.")


@router.post(
    "/signup",
    status_code=201,
    dependencies=[Depends(limit_login), Depends(check_signup_open)],
)
async def sign_up(data: SignupInput, session: Session) -> AccountOutput:
    user = await user_service.sign_up(session, data)
    return await account_reply(session, user)


@router.post("/login", dependencies=[Depends(limit_login)])
async def log_in(data: LoginInput, session: Session) -> AccountOutput:
    user = await user_service.log_in(session, data)
    return await account_reply(session, user)


@router.post("/mcp-token")
async def create_mcp_token(user: CurrentUser) -> TokenOutput:
    """A longer-lasting token to paste into an MCP client such as Cursor."""
    logger.info("MCP token created: user %s", user.id)
    return user_service.make_token(user, days=get_settings().mcp_token_days)
