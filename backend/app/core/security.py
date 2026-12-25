"""Password hashing and login tokens.

Passwords are HASHED: turned into scrambled text that can't be turned back.
Tokens are SIGNED: anyone holding one can read it, but nobody can change it
without our JWT_SECRET. So a token only contains a user id, nothing private.
"""

import asyncio
import uuid
from datetime import UTC, datetime

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.core.config import get_settings

TOKEN_ALGORITHM = "HS256"
TOKEN_ISSUER = "twiggy-genie"

# Argon2id with the settings OWASP recommends: 19 MiB of memory, 2 passes.
# It is slow on purpose, so guessing millions of passwords takes too long.
password_hasher = PasswordHasher(time_cost=2, memory_cost=19 * 1024, parallelism=1)

# Hash at most 4 passwords at once, so many logins can't use up all the memory.
hashing_limit = asyncio.Semaphore(4)

# Checked when an email is unknown, so that login takes equally long either way.
FAKE_HASH = password_hasher.hash("no-such-user")


# ---------- Passwords ----------


async def hash_password(password: str) -> str:
    """Turn a password into a hash that is safe to store."""
    async with hashing_limit:
        # to_thread lets the server answer other requests while this runs.
        return await asyncio.to_thread(password_hasher.hash, password)


async def verify_password(password: str, stored_hash: str) -> bool:
    """Check a password against the stored hash."""
    async with hashing_limit:
        try:
            return await asyncio.to_thread(password_hasher.verify, stored_hash, password)
        except (VerificationError, InvalidHashError):
            return False


# ---------- Tokens ----------


def get_jwt_secret() -> str:
    """Return the signing secret, or stop with a clear message if it is weak."""
    secret = get_settings().jwt_secret.get_secret_value()
    if len(secret) < 32:
        raise RuntimeError(
            "JWT_SECRET must have at least 32 characters. See backend/.env.example."
        )
    return secret


def create_token(user_id: uuid.UUID, expires_at: datetime) -> str:
    """Create a signed token that says who the user is."""
    claims = {
        "iss": TOKEN_ISSUER,  # who made the token
        "sub": str(user_id),  # who the token belongs to
        "iat": datetime.now(UTC),  # when it was made
        "exp": expires_at,  # when it stops working
    }
    return jwt.encode(claims, get_jwt_secret(), algorithm=TOKEN_ALGORITHM)


def read_token(token: str) -> uuid.UUID | None:
    """Return the user id, or None if the token is changed, damaged or expired."""
    try:
        claims = jwt.decode(
            token,
            get_jwt_secret(),
            algorithms=[TOKEN_ALGORITHM],  # refuses unsigned tokens
            issuer=TOKEN_ISSUER,
            options={"require": ["iss", "sub", "iat", "exp"]},
        )
        return uuid.UUID(claims["sub"])
    except (jwt.InvalidTokenError, ValueError):
        return None
