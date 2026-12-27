"""Test setup. Database tests use a throwaway local Postgres, never Supabase."""

import asyncio
import os
import secrets
from collections.abc import Iterator

import pytest
from sqlalchemy.engine import make_url

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL", "")
if TEST_DATABASE_URL and make_url(TEST_DATABASE_URL).host not in ("localhost", "127.0.0.1"):
    raise RuntimeError("TEST_DATABASE_URL must be local: the tests delete all users.")

# Set before the app is imported. These win over backend/.env.
os.environ["DATABASE_URL"] = TEST_DATABASE_URL
os.environ["REDIS_URL"] = os.environ.get("TEST_REDIS_URL", "")  # never the real one
for limit in ("CHAT_PER_MINUTE", "CHAT_PER_DAY", "CHAT_PER_DAY_PER_IP",
              "CHAT_PER_DAY_TEST_USERS", "GUEST_PER_MINUTE", "LOGIN_PER_MINUTE",
              "MCP_PER_MINUTE", "EVAL_TOKENS_PER_MINUTE"):  # fmt: skip
    os.environ[limit] = "1000000"  # test_rate_limits.py sets its own
os.environ["LANGFUSE_PUBLIC_KEY"] = ""  # the tests never write to the real Langfuse
os.environ["LANGFUSE_SECRET_KEY"] = ""
os.environ["JWT_SECRET"] = secrets.token_urlsafe(48)

from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import Engine, create_engine, text  # noqa: E402

from app.core.cache import close_cache, get_redis  # noqa: E402
from app.core.config import BACKEND_DIR  # noqa: E402
from app.db.seed import seed  # noqa: E402
from app.db.session import (  # noqa: E402
    get_database_url,
    get_engine,
    get_session_factory,
)
from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def database() -> Iterator[Engine]:
    url = get_database_url()
    if url is None:
        pytest.skip("Set TEST_DATABASE_URL to run database tests (see README).")
    command.upgrade(Config(BACKEND_DIR / "alembic.ini"), "head")
    engine = create_engine(url)
    yield engine
    engine.dispose()


@pytest.fixture(scope="session")
def running_app(database: Engine) -> Iterator[TestClient]:
    with TestClient(app) as client:
        yield client


@pytest.fixture
def client(running_app: TestClient, database: Engine) -> TestClient:
    """A client with no users in the database."""
    with database.begin() as connection:
        connection.execute(text("TRUNCATE users CASCADE"))
    return running_app


@pytest.fixture(scope="session")
def catalogue(database: Engine) -> None:
    """Load the restaurants and dishes once."""

    async def load() -> None:
        await seed()
        await close_cache()
        await get_engine().dispose()  # the app opens its own connections

    get_redis.cache_clear()  # earlier tests may have used it in the app's event loop
    asyncio.run(load())
    get_redis.cache_clear()
    get_engine.cache_clear()
    get_session_factory.cache_clear()


@pytest.fixture
def api(catalogue: None, client: TestClient) -> TestClient:
    """A client with the restaurants and dishes loaded."""
    return client
