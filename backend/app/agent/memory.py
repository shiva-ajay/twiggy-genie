"""Genie's memory: LangGraph saves each conversation in our Postgres database."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from psycopg import OperationalError
from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

from app.db.session import DEAD_AFTER_MS, get_database_url

logger = logging.getLogger(__name__)


@asynccontextmanager
async def open_memory() -> AsyncIterator[AsyncPostgresSaver | None]:
    """Open the memory when the server starts, and close it when the server stops."""
    url = get_database_url()
    if url is None:
        yield None
        return
    pool = AsyncConnectionPool(
        url.set(drivername="postgresql").render_as_string(hide_password=False),
        min_size=1,
        max_size=2,  # these take real places, see use_shared_port in db/session.py
        timeout=15,  # seconds to wait for a free connection
        open=False,
        check=AsyncConnectionPool.check_connection,  # replaces dropped connections
        # LangGraph needs the first three settings.
        kwargs={
            "autocommit": True,
            "prepare_threshold": 0,
            "row_factory": dict_row,
            "connect_timeout": 5,
            "tcp_user_timeout": DEAD_AFTER_MS,
        },
    )
    async with pool:
        memory = AsyncPostgresSaver(pool)
        try:
            await memory.setup()  # creates LangGraph's own tables the first time
        except OperationalError as error:
            logger.error("Genie's memory isn't ready: %s", type(error).__name__)
        yield memory
