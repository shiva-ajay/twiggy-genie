"""Database connection, shared by the whole app."""

from functools import lru_cache

from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from app.core.config import get_settings


@lru_cache
def get_engine() -> AsyncEngine | None:
    """Return the engine, or None if DATABASE_URL is not set."""
    raw_url = get_settings().database_url.get_secret_value().strip()
    if not raw_url:
        return None
    # Supabase gives a "postgresql://" URL; SQLAlchemy needs the driver named.
    url = make_url(raw_url).set(drivername="postgresql+psycopg")
    return create_async_engine(
        url,
        pool_size=5,
        max_overflow=5,
        pool_pre_ping=True,  # replaces connections the server has dropped
        connect_args={"connect_timeout": 5},
    )


async def ping_database(engine: AsyncEngine) -> None:
    """Raise an error if the database can't be reached."""
    async with engine.connect() as connection:
        await connection.execute(text("SELECT 1"))
