"""Database connection, shared by the whole app."""

from functools import lru_cache

from sqlalchemy import URL, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import get_settings


def get_database_url() -> URL | None:
    """Return the database address, or None if DATABASE_URL is not set."""
    raw_url = get_settings().database_url.get_secret_value().strip()
    if not raw_url:
        return None
    # Supabase gives a "postgresql://" URL; SQLAlchemy needs the driver named.
    return make_url(raw_url).set(drivername="postgresql+psycopg")


@lru_cache
def get_engine() -> AsyncEngine | None:
    """Return the engine, or None if DATABASE_URL is not set."""
    url = get_database_url()
    if url is None:
        return None
    return create_async_engine(
        url,
        pool_size=5,
        max_overflow=5,
        pool_pre_ping=True,  # replaces connections the server has dropped
        connect_args={"connect_timeout": 5},
    )


@lru_cache
def get_session_factory() -> async_sessionmaker[AsyncSession]:
    """Return the factory that opens sessions. One session = one unit of work."""
    engine = get_engine()
    if engine is None:
        raise RuntimeError("DATABASE_URL is not set. Add it to backend/.env.")
    return async_sessionmaker(engine, expire_on_commit=False)


async def ping_database(engine: AsyncEngine) -> None:
    """Raise an error if the database can't be reached."""
    async with engine.connect() as connection:
        await connection.execute(text("SELECT 1"))
