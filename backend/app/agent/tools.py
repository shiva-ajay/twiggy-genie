"""Connects Genie to our MCP server, the same one that Claude and Cursor use.

Genie runs inside the same app, so its requests don't travel over the internet.
Everything else is the same: the MCP protocol, the user's token and the 8 tools.

Genie has one more tool, save_allergy. It changes the profile, so apps like Claude and
Cursor don't get it.
"""

import json
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Any

import httpx2
from mcp import Client
from mcp.client.streamable_http import streamable_http_client
from pydantic import ValidationError

from app.core.tracing import Trace
from app.db.session import get_session_factory
from app.mcp_server.server import mcp_app
from app.schemas.user import AllergyInput
from app.services import user_service

logger = logging.getLogger(__name__)

# Only our own code may call this tool, after the user has said yes.
PLACE_ORDER = "place_order"
ADD_TO_CART = "add_to_cart"
SEARCH = "search_restaurants"
CANCEL_ORDER = "cancel_order"
SAVE_ALLERGY = "save_allergy"

SAVE_ALLERGY_TOOL = {
    "type": "function",
    "function": {
        "name": SAVE_ALLERGY,
        "description": (
            "Add the user's own allergies to their profile, for this order and all later "
            "ones. Only for an allergy that the user says they have themselves. "
            "It can't remove one."
        ),
        "parameters": AllergyInput.model_json_schema(),
    },
}


@dataclass
class ToolResult:
    ok: bool
    data: dict[str, Any]  # what the tool returned
    error: str = ""  # such as "ALLERGEN_BLOCKED: Lemon Rice can't be added"


class Tools:
    def __init__(self, client: Client, token: str, trace: Trace) -> None:
        self.client = client
        self.token = token
        self.trace = trace

    async def list_for_model(self) -> list[dict[str, Any]]:
        """The tools the AI may use, in the format that AI models expect."""
        result = await self.client.list_tools()
        from_mcp = [
            {
                "type": "function",
                "function": {
                    "name": tool.name,
                    "description": tool.description,
                    "parameters": tool.input_schema,
                },
            }
            for tool in result.tools
            if tool.name != PLACE_ORDER
        ]
        return [*from_mcp, SAVE_ALLERGY_TOOL]

    async def call(self, name: str, inputs: dict[str, Any]) -> ToolResult:
        """Run a tool, and record it in Langfuse."""
        step = self.trace.start("tool", name, inputs)
        result = await self.run(name, inputs)
        step.finish(result.data, result.error)
        return result

    async def run(self, name: str, inputs: dict[str, Any]) -> ToolResult:
        """A failure becomes a result too, so the chat can carry on."""
        try:
            if name == SAVE_ALLERGY:
                return await self.save_allergy(inputs)
            result = await self.client.call_tool(name, inputs)
        except Exception as error:
            logger.exception("Tool %s crashed: %s", name, type(error).__name__)
            message = "TOOL_FAILED: No answer came back. Check before trying again."
            return ToolResult(ok=False, data={}, error=message)
        if result.is_error:
            # The library puts its own words in front of our "CODE: message".
            error = result.content[0].text.removeprefix(f"Error executing tool {name}: ")
            return ToolResult(ok=False, data={}, error=error)
        return ToolResult(ok=True, data=result.structured_content or {})

    async def save_allergy(self, inputs: dict[str, Any]) -> ToolResult:
        """Save the user's own allergy. The token says whose profile it is, not the AI."""
        try:
            data = AllergyInput.model_validate(inputs)
        except ValidationError:
            message = "INVALID_INPUT: Use only the allergens in the tool's list."
            return ToolResult(ok=False, data={}, error=message)
        async with get_session_factory()() as session:
            user = await user_service.get_user_by_token(session, self.token)
            profile = await user_service.add_allergies(session, user, data.allergens)
            return ToolResult(ok=True, data={"saved_allergies": profile.allergens})

    async def call_for_model(
        self, name: str, inputs_json: str, may_replace_with: str | None, avoid: list[str]
    ) -> ToolResult:
        """Run a tool that the AI asked for. The AI can't use place_order.

        may_replace_with is the dish that the user was just asked about. The AI may empty
        the cart only for that dish.
        avoid holds the allergens mentioned earlier in this chat. The AI may forget them.
        """
        if name == PLACE_ORDER:
            message = "NOT_ALLOWED: Call preview_order. The app asks the user to confirm."
            return ToolResult(ok=False, data={}, error=message)
        try:
            inputs = json.loads(inputs_json or "{}")
        except json.JSONDecodeError:
            inputs = None
        if not isinstance(inputs, dict):
            message = "INVALID_INPUT: The inputs must be a JSON object."
            return ToolResult(ok=False, data={}, error=message)
        if name == ADD_TO_CART:
            dish_id = str(inputs.get("dish_id")).upper()
            if dish_id != may_replace_with:
                inputs["replace_cart"] = False
        if name in (SEARCH, ADD_TO_CART) and avoid:
            asked = inputs.get("exclude_allergens", [])
            if isinstance(asked, list):  # anything else is refused by the tool
                inputs["exclude_allergens"] = asked + avoid
        return await self.call(name, inputs)


@asynccontextmanager
async def connect_tools(token: str, trace: Trace) -> AsyncIterator[Tools]:
    """Connect to the MCP server as this user."""
    http_client = httpx2.AsyncClient(
        transport=httpx2.ASGITransport(app=mcp_app),
        headers={"Authorization": f"Bearer {token}"},
        timeout=30,
    )
    server = streamable_http_client("http://genie/mcp", http_client=http_client)
    # The MCP client would wrap our errors in its own, so carry them past it.
    problem = None
    async with http_client, Client(server) as client:
        try:
            yield Tools(client, token, trace)
        except Exception as error:
            problem = error
    if problem:
        raise problem
