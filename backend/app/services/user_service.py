"""Accounts, profiles and tokens."""

import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, not_authenticated
from app.core.security import (
    FAKE_HASH,
    create_token,
    hash_password,
    read_token,
    verify_password,
)
from app.db.models import Profile, User
from app.schemas.user import (
    EvalTokenInput,
    LoginInput,
    ProfileInput,
    SignupInput,
    TokenOutput,
)
from app.services import cart_service

logger = logging.getLogger(__name__)

# ---------- Accounts ----------


async def sign_up(session: AsyncSession, data: SignupInput) -> User:
    password_hash = await hash_password(data.password.get_secret_value())
    user = User(email=data.email, password_hash=password_hash, is_eval=False)
    session.add(user)
    try:
        await session.flush()  # sends the user to the database, which creates user.id
    except IntegrityError:
        # The database refuses a second account with the same email,
        # even if two people sign up at the same moment.
        logger.warning("Signup refused: email already used")
        message = "An account with this email already exists."
        raise AppError(409, "EMAIL_TAKEN", message) from None

    session.add(Profile(user_id=user.id, **data.profile.model_dump()))
    await session.commit()  # saves the user and profile together
    logger.info("Signup: user %s", user.id)
    return user


async def log_in(session: AsyncSession, data: LoginInput) -> User:
    query = select(User).where(func.lower(User.email) == data.email)
    user = await session.scalar(query)

    stored_hash = user.password_hash if user else FAKE_HASH
    is_correct = await verify_password(data.password.get_secret_value(), stored_hash)

    if user is None:
        logger.warning("Login failed: unknown email")
    elif not is_correct:
        logger.warning("Login failed: wrong password for user %s", user.id)

    if user is None or not is_correct:
        # The same reply for both cases, so nobody can find out who has an account.
        raise AppError(401, "WRONG_LOGIN", "The email or password is wrong.")
    logger.info("Login: user %s", user.id)
    return user


async def create_eval_user(session: AsyncSession, data: EvalTokenInput) -> User:
    """Always creates a new user, so this can never open an existing account."""
    user = User(is_eval=True)  # no email or password, so nobody can log in as them
    session.add(user)
    await session.flush()
    profile = Profile(
        user_id=user.id,
        city=data.city,
        diet=data.diet,
        allergens=data.allergens,
        default_budget=data.budget,
    )
    session.add(profile)
    await session.commit()
    logger.info("Test user created: user %s", user.id)
    return user


# ---------- Profiles ----------


async def get_profile(session: AsyncSession, user: User) -> Profile:
    return await session.get_one(Profile, user.id)


async def update_profile(
    session: AsyncSession, user: User, data: ProfileInput
) -> Profile:
    """Replace the whole profile. Fields that were left out become empty."""
    profile = await get_profile(session, user)
    await cart_service.lock_user(session, profile)
    if data.city != profile.city:
        await cart_service.empty_cart(session, user.id)  # restaurants deliver in one city
    for name, value in data.model_dump().items():
        setattr(profile, name, value)  # same as: profile.city = data.city, and so on
    # A preview shows the address and total, so it must match the new profile.
    await cart_service.cancel_previews(session, user.id)
    await session.commit()
    logger.info("Profile updated: user %s", user.id)
    return profile


async def add_allergies(
    session: AsyncSession, user: User, allergens: list[str]
) -> Profile:
    """Save allergies that the user told Genie. This only adds, and never removes one."""
    profile = await get_profile(session, user)
    await cart_service.lock_user(session, profile)
    profile.allergens = sorted(set(profile.allergens + allergens))
    # The cart may hold a dish that is unsafe now, so an old preview must not be ordered.
    await cart_service.cancel_previews(session, user.id)
    await session.commit()
    logger.info("Allergies added from the chat: user %s", user.id)
    return profile


# ---------- Tokens ----------


def make_token(user: User, days: int) -> TokenOutput:
    expires_at = datetime.now(UTC) + timedelta(days=days)
    return TokenOutput(token=create_token(user.id, expires_at), expires_at=expires_at)


async def get_user_by_token(session: AsyncSession, token: str) -> User:
    """Find who is calling. REST and MCP both use this."""
    user_id = read_token(token)
    if user_id is None:
        logger.warning("Token refused: changed, damaged or expired")
        raise not_authenticated()
    user = await session.get(User, user_id)
    if user is None:  # the account was deleted
        logger.warning("Token refused: no such user")
        raise not_authenticated()
    return user
