"""Things that routes ask for: a database session and the logged-in user."""

from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import not_authenticated
from app.db.models import User
from app.db.session import get_session_factory
from app.services import user_service


async def get_session() -> AsyncIterator[AsyncSession]:
    """Open a session for one request. Services decide when to commit."""
    async with get_session_factory()() as session:
        yield session


Session = Annotated[AsyncSession, Depends(get_session)]
_bearer = HTTPBearer(auto_error=False)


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
