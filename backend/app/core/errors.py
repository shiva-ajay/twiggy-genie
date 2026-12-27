"""One error format for the whole API: {"error": {"code": ..., "message": ...}}."""

import logging
from http import HTTPStatus

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError
from sqlalchemy.exc import TimeoutError as NoFreeConnection
from starlette.exceptions import HTTPException

logger = logging.getLogger(__name__)

# Customers see this when the database is down. The real reason is in the log.
DATABASE_DOWN = "We're having trouble right now. Please try again in a moment."


class AppError(Exception):
    """An expected problem that the user should be told about."""

    def __init__(
        self, status_code: int, code: str, message: str, retry_after: int | None = None
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.retry_after = retry_after  # seconds


def not_authenticated() -> AppError:
    message = "Log in again: the token is missing, invalid or expired."
    return AppError(401, "NOT_AUTHENTICATED", message)


def error_reply(status_code: int, code: str, message: str) -> JSONResponse:
    body = {"error": {"code": code, "message": message}}
    return JSONResponse(body, status_code=status_code)


async def handle_app_error(_: Request, error: AppError) -> JSONResponse:
    """Errors that our own code raises."""
    reply = error_reply(error.status_code, error.code, error.message)
    if error.status_code == 401:
        reply.headers["WWW-Authenticate"] = "Bearer"
    if error.retry_after is not None:
        reply.headers["Retry-After"] = str(error.retry_after)
    return reply


async def handle_invalid_input(_: Request, error: RequestValidationError) -> JSONResponse:
    """The request has missing or wrong fields.

    FastAPI's own reply repeats what was sent, which could include a password.
    Ours only names each field and what is wrong with it.
    """
    fields = []
    for problem in error.errors():
        # An empty name means that the whole body is missing or unreadable.
        name = ".".join(str(part) for part in problem["loc"][1:]) or "body"
        fields.append({"field": name, "message": problem["msg"]})
    logger.warning("Invalid input in: %s", ", ".join(item["field"] for item in fields))
    body = {
        "code": "INVALID_INPUT",
        "message": "Some fields are missing or invalid.",
        "fields": fields,
    }
    return JSONResponse({"error": body}, status_code=422)


async def handle_http_error(_: Request, error: HTTPException) -> JSONResponse:
    """FastAPI's own errors, such as an unknown path (404)."""
    code = HTTPStatus(error.status_code).name  # 404 -> "NOT_FOUND"
    reply = error_reply(error.status_code, code, str(error.detail))
    reply.headers.update(error.headers or {})
    return reply


async def handle_database_down(_: Request, error: Exception) -> JSONResponse:
    logger.error("Database problem: %s", error)
    return error_reply(503, "DATABASE_UNAVAILABLE", DATABASE_DOWN)


async def handle_unexpected_error(_: Request, error: Exception) -> JSONResponse:
    """A bug. The details go to the server log, never to the user."""
    return error_reply(500, "SERVER_ERROR", "Something went wrong on our side.")


def add_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(AppError, handle_app_error)
    app.add_exception_handler(RequestValidationError, handle_invalid_input)
    app.add_exception_handler(HTTPException, handle_http_error)
    app.add_exception_handler(OperationalError, handle_database_down)
    app.add_exception_handler(NoFreeConnection, handle_database_down)
    app.add_exception_handler(Exception, handle_unexpected_error)
