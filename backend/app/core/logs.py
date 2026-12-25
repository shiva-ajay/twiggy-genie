"""Server logs: one line per request, plus one line per important event.

Never log passwords, tokens or emails. Use the user id instead.
"""

import logging
import time
from collections.abc import Awaitable, Callable
from urllib.parse import quote

from fastapi import Request, Response

logger = logging.getLogger(__name__)


def set_up_logs() -> None:
    logging.basicConfig(
        format="%(asctime)s | %(levelname)-7s | %(message)s", datefmt="%Y-%m-%d %H:%M:%S"
    )
    logging.getLogger("app").setLevel(logging.INFO)  # our code
    # log_request below replaces Uvicorn's own line for each request.
    logging.getLogger("uvicorn.access").disabled = True


async def log_request(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    """Runs around every request and logs the result and how long it took."""
    started = time.perf_counter()
    status = 500  # stays 500 if the request crashes
    try:
        response = await call_next(request)
        status = response.status_code
        return response
    finally:
        milliseconds = (time.perf_counter() - started) * 1000
        # quote() stops a path with a line break from faking a log line.
        path = quote(request.url.path, safe="/%")
        logger.info("%s %s -> %s (%.0f ms)", request.method, path, status, milliseconds)
