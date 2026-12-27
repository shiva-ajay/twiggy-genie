"""Things that routes ask for: a database session, the logged-in user and rate limits."""

from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import not_authenticated
from app.core.rate_limits import DAY, MINUTE, check_limit
from app.db.models import Profile, User
from app.db.session import get_session_factory
from app.services import user_service


async def get_session() -> AsyncIterator[AsyncSession]:
    """Open a session for one request. Services decide when to commit."""
    async with get_session_factory()() as session:
        yield session


Session = Annotated[AsyncSession, Depends(get_session)]
_bearer = HTTPBearer(auto_error=False)
GUEST_CITY = "Hyderabad"  # the same as DEFAULT_CITY on the website


async def get_current_user(
    session: Session,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> User:
    if credentials is None:
        raise not_authenticated()
    return await user_service.get_user_by_token(session, credentials.credentials)


CurrentUser = Annotated[User, Depends(get_current_user)]


def get_token(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> str:
    if credentials is None:
        raise not_authenticated()
    return credentials.credentials


# Genie passes the user's token on to the MCP server.
CurrentToken = Annotated[str, Depends(get_token)]


# ---------- Rate limits ----------
# A route uses one with dependencies=[Depends(limit_login)]. It runs before the route.


def get_ip(request: Request) -> str:
    """The visitor's address. On Render, every request comes through Cloudflare, which
    writes the real address in this header. A visitor can fake X-Forwarded-For, but not this.
    """
    if get_settings().render and "CF-Connecting-IP" in request.headers:
        return request.headers["CF-Connecting-IP"]
    return request.client.host if request.client else "unknown"


async def get_viewer(
    request: Request,
    session: Session,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> Profile:
    """Who is looking at the food: the logged-in user, or a guest.

    A guest has no diet or allergies, and is never saved. Guests can only look: the cart,
    orders, profile and chat use CurrentUser, which refuses them.
    """
    if credentials is None:
        await check_limit("guest", get_ip(request), get_settings().guest_per_minute, MINUTE)
        return Profile(city=GUEST_CITY, diet="nonveg", allergens=[])
    user = await user_service.get_user_by_token(session, credentials.credentials)
    return await user_service.get_profile(session, user)


Viewer = Annotated[Profile, Depends(get_viewer)]


async def limit_login(request: Request) -> None:
    await check_limit("login", get_ip(request), get_settings().login_per_minute, MINUTE)


async def limit_eval_tokens(request: Request) -> None:
    limit = get_settings().eval_tokens_per_minute
    await check_limit("eval", get_ip(request), limit, MINUTE)


async def limit_chat(user: CurrentUser, request: Request) -> None:
    """Every chat message costs AI credit, so it must pass all of these limits."""
    settings = get_settings()
    await check_limit("chat", str(user.id), settings.chat_per_minute, MINUTE)
    await check_limit("chat", str(user.id), settings.chat_per_day, DAY)
    # Anyone can get a new test user from /api/eval/token, with a new daily limit.
    # So we also count the visitor's address, and all test users together.
    await check_limit("chat-ip", get_ip(request), settings.chat_per_day_per_ip, DAY)
    if user.is_eval:
        await check_limit("chat", "test-users", settings.chat_per_day_test_users, DAY)
