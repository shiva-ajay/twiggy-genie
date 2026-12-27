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

LOCAL_HOSTS = ("localhost", "127.0.0.1")
SHARED_PORT = 6543
DEAD_AFTER_MS = 10_000  # give up on a connection that stops answering, such as after Wi-Fi drops


def get_database_url() -> URL | None:
    """Return the database address, or None if DATABASE_URL is not set."""
    raw_url = get_settings().database_url.get_secret_value().strip()
    if not raw_url:
        return None
    # Supabase gives a "postgresql://" URL; SQLAlchemy needs the driver named.
    url = make_url(raw_url).set(drivername="postgresql+psycopg")
    if url.host not in LOCAL_HOSTS and "sslmode" not in url.query:
        # Without this, Postgres may silently fall back to an unencrypted connection.
        url = url.update_query_dict({"sslmode": "require"})
    return url


def use_shared_port(url: URL) -> URL:
    """Supabase has two ports. On 5432 every connection takes one of 15 places, even when it
    does nothing, and the 16th is refused. On 6543 connections share the places, so each one
    is only used during a transaction. Other databases have one port.
    """
    if url.host and url.host.endswith(".pooler.supabase.com"):
        return url.set(port=SHARED_PORT)
    return url


@lru_cache
def get_engine() -> AsyncEngine | None:
    """Return the engine, or None if DATABASE_URL is not set."""
    url = get_database_url()
    if url is None:
        return None
    return create_async_engine(
        use_shared_port(url),
        # When all 5 are busy, a request waits for a free one instead of failing.
        pool_size=5,
        max_overflow=0,
        pool_pre_ping=True,  # replaces connections the server has dropped
        connect_args={
            "connect_timeout": 5,
            "tcp_user_timeout": DEAD_AFTER_MS,
            "prepare_threshold": None,  # prepared statements don't work on the shared port
        },
        hide_parameters=True,  # keeps emails and hashes out of error logs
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
