"""Rate limits: how often one person may call the APIs that cost money or guard accounts.

We count requests in Redis. The key contains the number of the current minute (or day),
so a new minute starts counting from zero by itself.
"""

import logging
import math
import time

from redis.exceptions import RedisError

from app.core.cache import get_redis
from app.core.errors import AppError

logger = logging.getLogger(__name__)

MINUTE = 60
DAY = 24 * 60 * 60

# Used without Redis. Each server then counts for itself, which is better than no limit.
_counts: dict[str, int] = {}
MAX_COUNTS = 10_000


async def check_limit(name: str, who: str, limit: int, seconds: int) -> None:
    """Count this request, and refuse it if there were too many in this minute or day.

    who is a user id, or an IP address when nobody is logged in yet.
    """
    now = int(time.time())
    window = now // seconds  # the number of this minute, or of this day
    used = await count_request(f"limit:{name}:{who}:{seconds}:{window}", seconds)
    if used <= limit:
        return

    logger.warning("Rate limit reached: %s, %d per %d seconds", name, limit, seconds)
    wait = seconds - now % seconds  # until the next minute or day starts
    message = f"Too many requests. Try again in {describe_wait(wait)}."
    raise AppError(429, "RATE_LIMITED", message, retry_after=wait)


async def count_request(key: str, seconds: int) -> int:
    """Add 1 and return the new count."""
    redis = get_redis()
    if redis is not None:
        try:
            async with redis.pipeline() as both:  # sends the two commands together
                both.incr(key)
                both.expire(key, seconds)  # Redis deletes old counts by itself
                results = await both.execute()
            return results[0]
        except RedisError as error:
            # Only the type: the full message could contain the address.
            logger.warning("Redis problem: %s. Counting in memory.", type(error).__name__)

    if len(_counts) >= MAX_COUNTS:
        _counts.clear()  # so that old counts can't fill the memory
    _counts[key] = _counts.get(key, 0) + 1
    return _counts[key]


def describe_wait(seconds: int) -> str:
    """Rounded up, so that nobody comes back too early."""
    if seconds < 2 * MINUTE:
        return f"{seconds} seconds"
    if seconds < 2 * 60 * MINUTE:
        return f"{math.ceil(seconds / MINUTE)} minutes"
    return f"{math.ceil(seconds / (60 * MINUTE))} hours"
