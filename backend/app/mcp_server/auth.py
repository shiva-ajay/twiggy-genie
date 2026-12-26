"""Checks the token on every MCP request. No valid token = 401."""

import logging

from mcp.server.auth.provider import AccessToken, TokenVerifier

from app.core.security import read_token

logger = logging.getLogger(__name__)


class TokenChecker(TokenVerifier):
    """The MCP library calls verify_token before it runs anything."""

    async def verify_token(self, token: str) -> AccessToken | None:
        user_id = read_token(token)
        if user_id is None:
            logger.warning("MCP token refused: changed, damaged or expired")
            return None
        return AccessToken(token=token, client_id=str(user_id), scopes=[])
