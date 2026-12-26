"""A cache in Redis: a quick copy of data that is the same for everyone.

The database stays the truth. Without REDIS_URL, or when Redis is down, every read
says "not saved" and the app asks the database instead.
"""

import json
import logging
from functools import lru_cache
from typing import Any

from redis.asyncio import Redis
from redis.asyncio.retry import Retry
from redis.backoff import NoBackoff
from redis.exceptions import RedisError

from app.core.config import get_settings

logger = logging.getLogger(__name__)

KEEP_SECONDS = 60 * 60  # one hour
TIMEOUT_SECONDS = 1  # a slow cache is worse than no cache


@lru_cache
def get_redis() -> Redis | None:
    """Return the connection, or None if REDIS_URL is not set."""
    url = get_settings().redis_url.get_secret_value().strip()
    if not url:
        return None
    return Redis.from_url(
        url,
        socket_timeout=TIMEOUT_SECONDS,
        socket_connect_timeout=TIMEOUT_SECONDS,
        retry=Retry(NoBackoff(), 0),  # don't try again: go straight to the database
    )


async def read_cache(key: str) -> Any | None:
    """Return the saved data, or None if there is none."""
    redis = get_redis()
    if redis is None:
        return None
    try:
        saved = await redis.get(key)
    except RedisError as error:
        # Only the type: the full message could contain the address.
        logger.warning("Redis problem: %s. Using the database.", type(error).__name__)
        return None
    return json.loads(saved) if saved else None


async def save_cache(key: str, data: Any) -> None:
    redis = get_redis()
    if redis is None:
        return
    try:
        await redis.set(key, json.dumps(data), ex=KEEP_SECONDS)
    except RedisError as error:
        logger.warning("Redis problem: %s. Nothing saved.", type(error).__name__)


async def delete_cache(keys: list[str]) -> None:
    """Unlike the others, this one fails loudly: old data must not stay behind."""
    redis = get_redis()
    if redis is not None:
        await redis.delete(*keys)


async def close_cache() -> None:
    redis = get_redis()
    if redis is not None:
        await redis.aclose()
