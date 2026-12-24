import logging
from typing import Literal

from fastapi import APIRouter, Response, status
from pydantic import BaseModel

from app.db.session import get_engine, ping_database

logger = logging.getLogger(__name__)
router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    database: Literal["connected", "not_configured", "unreachable"]


@router.get("/health")
async def health(response: Response) -> HealthResponse:
    """Report whether the server is running and can reach the database."""
    try:
        engine = get_engine()
        if engine is None:
            return HealthResponse(status="ok", database="not_configured")
        await ping_database(engine)
    except Exception as error:
        # Log only the error type: the full message can contain connection details.
        logger.error("Database check failed: %s", type(error).__name__)
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return HealthResponse(status="degraded", database="unreachable")
    return HealthResponse(status="ok", database="connected")
