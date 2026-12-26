from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.routing import Route

from app.agent.graph import build_genie
from app.agent.memory import open_memory
from app.api import auth, cart, chat, eval, health, orders, profile, restaurants
from app.core.cache import close_cache
from app.core.config import get_settings
from app.core.errors import add_error_handlers
from app.core.logs import log_request, set_up_logs
from app.core.security import get_jwt_secret
from app.core.tracing import close_tracing
from app.db.session import get_engine
from app.mcp_server.server import mcp, mcp_app

set_up_logs()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    get_jwt_secret()  # refuse to start without a strong secret
    async with mcp.session_manager.run(), open_memory() as memory:
        app.state.genie = build_genie(memory)
        yield
    close_tracing()
    await close_cache()
    engine = get_engine()
    if engine is not None:
        await engine.dispose()


app = FastAPI(title="Twiggy Genie API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[get_settings().frontend_origin],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.middleware("http")(log_request)
add_error_handlers(app)

for module in (health, auth, profile, eval, restaurants, cart, orders, chat):
    app.include_router(module.router)

# The MCP server for AI apps. It runs inside this same server.
app.router.routes.append(Route("/mcp", endpoint=mcp_app))
