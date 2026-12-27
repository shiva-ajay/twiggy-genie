"""Conversations with Genie: find them, run them and save them.

Genie's thinking is in app/agent. This file saves what the user sees.
"""

import logging
import uuid
from collections.abc import AsyncIterator
from typing import Any

import psycopg
from langgraph.types import Command
from sqlalchemy import select
from sqlalchemy.exc import OperationalError
from sqlalchemy.exc import TimeoutError as NoFreeConnection
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.graph import Context, Genie, new_message
from app.agent.prompts import describe_user, write_order_placed
from app.agent.tools import connect_tools
from app.core.errors import AppError
from app.core.tracing import Trace
from app.db.models import Conversation, Message, Profile
from app.db.session import get_session_factory
from app.schemas.chat import ConversationOutput, ConversationSummary, MessageOutput
from app.schemas.user import ProfileOutput
from app.services import cart_service, order_service, user_service

logger = logging.getLogger(__name__)

MAX_CONVERSATIONS_LISTED = 20
ORDERS_SHOWN_TO_GENIE = 5
TITLE_LENGTH = 60

Event = tuple[str, dict[str, Any]]  # its name and its data

# Conversations that are being answered right now.
_busy: set[uuid.UUID] = set()


# ---------- Chat history ----------


async def get_conversation(
    session: AsyncSession, user_id: uuid.UUID, conversation_id: uuid.UUID
) -> Conversation:
    conversation = await session.get(Conversation, conversation_id)
    # Someone else's conversation gets the same reply as one that doesn't exist.
    if conversation is None or conversation.user_id != user_id:
        raise AppError(404, "CONVERSATION_NOT_FOUND", "This conversation doesn't exist.")
    return conversation


async def create_conversation(
    session: AsyncSession, user_id: uuid.UUID, first_message: str
) -> Conversation:
    conversation = Conversation(user_id=user_id, title=first_message[:TITLE_LENGTH])
    session.add(conversation)
    await session.commit()
    return conversation


async def list_conversations(
    session: AsyncSession, user_id: uuid.UUID
) -> list[ConversationSummary]:
    rows = await session.scalars(
        select(Conversation)
        .where(Conversation.user_id == user_id)
        .order_by(Conversation.created_at.desc())
        .limit(MAX_CONVERSATIONS_LISTED)
    )
    return [
        ConversationSummary(id=row.id, title=row.title, created_at=row.created_at)
        for row in rows
    ]


async def read_conversation(
    session: AsyncSession, user_id: uuid.UUID, conversation_id: uuid.UUID
) -> ConversationOutput:
    conversation = await get_conversation(session, user_id, conversation_id)
    rows = await session.scalars(
        select(Message).where(Message.conversation_id == conversation.id).order_by(Message.id)
    )
    messages = [
        MessageOutput(
            role=row.role,
            content=row.content,
            tool_trace=row.tool_trace,
            created_at=row.created_at,
        )
        for row in rows
    ]
    return ConversationOutput(
        id=conversation.id,
        title=conversation.title,
        created_at=conversation.created_at,
        messages=messages,
    )


async def save_message(
    conversation_id: uuid.UUID, role: str, text: str, tool_trace: list[dict] | None = None
) -> None:
    async with get_session_factory()() as session:
        message = Message(
            conversation_id=conversation_id, role=role, content=text, tool_trace=tool_trace
        )
        session.add(message)
        await session.commit()


# ---------- Talking to Genie ----------


async def tell_genie_about_user(session: AsyncSession, profile: Profile) -> str:
    cart = await cart_service.view_cart(session, profile)
    orders = await order_service.list_orders(session, profile)
    return describe_user(
        ProfileOutput.model_validate(profile),
        cart,
        orders[:ORDERS_SHOWN_TO_GENIE],
    )


async def read_about_user(token: str) -> str:
    """The same text again, after Genie changed the cart, the profile or an order."""
    async with get_session_factory()() as session:
        user = await user_service.get_user_by_token(session, token)
        profile = await user_service.get_profile(session, user)
        return await tell_genie_about_user(session, profile)


async def answer(
    genie: Genie,
    conversation_id: uuid.UUID,
    text: str,
    token: str,
    about_user: str,
    trace: Trace,
) -> AsyncIterator[Event]:
    """Answer one message. Sends events while Genie works, so the user can follow."""
    yield "conversation", {"id": str(conversation_id)}
    if conversation_id in _busy:
        message = "Genie is still answering your last message."
        yield "error", {"code": "GENIE_BUSY", "message": message}
        return

    _busy.add(conversation_id)
    reply, problem = None, ""
    try:
        await save_message(conversation_id, "user", text)
        tool_trace = []
        events = run_genie(genie, conversation_id, text, token, about_user, trace)
        async for name, data in events:
            if name == "tool_start":
                tool_trace.append(data)
            elif name == "tool_end":
                tool_trace[-1] = tool_trace[-1] | data
            elif name == "done":
                reply = data["reply"]
                await save_message(conversation_id, "assistant", reply, tool_trace)
            yield name, data
    except AppError as error:
        problem = error.code
        yield "error", {"code": error.code, "message": error.message}
    except (OperationalError, NoFreeConnection, psycopg.OperationalError) as error:
        logger.error("Database problem in chat: %s", type(error).__name__)
        problem = "DATABASE_UNAVAILABLE"
        message = "The database can't be reached. Try again in a moment."
        yield "error", {"code": "DATABASE_UNAVAILABLE", "message": message}
    except Exception:
        logger.exception("Genie crashed in conversation %s", conversation_id)
        problem = "SERVER_ERROR"
        message = "Something went wrong on our side."
        yield "error", {"code": "SERVER_ERROR", "message": message}
    finally:
        _busy.discard(conversation_id)
        trace.whole.finish(reply, problem)


async def run_genie(
    genie: Genie,
    conversation_id: uuid.UUID,
    text: str,
    token: str,
    about_user: str,
    trace: Trace,
) -> AsyncIterator[Event]:
    config = {"configurable": {"thread_id": str(conversation_id)}}
    saved = await genie.aget_state(config)
    # If Genie is waiting for a yes, this message is the answer to its question.
    if saved.interrupts:
        start = Command(resume=text)
    else:
        start = new_message(text, saved.values.get("cart_question"))

    order_placed = ""
    async with connect_tools(token, trace) as tools:
        context = Context(
            tools=tools,
            about_user=about_user,
            trace=trace,
            read_about_user=lambda: read_about_user(token),
        )
        async for event in genie.astream(
            start,
            config,
            context=context,
            stream_mode="custom",  # the events that our steps send
            durability="exit",  # save once at the end, not after every step
        ):
            name, data = event
            if name == "order_placed":
                order_placed = write_order_placed(data)
            yield event

    saved = await genie.aget_state(config)
    if saved.interrupts:  # Genie is waiting for a yes
        reply = saved.values["questions"][0]
    else:
        reply = saved.values["messages"][-1]["content"]
    if order_placed and reply != order_placed:  # Genie went on with a second order
        reply = f"{order_placed}\n\n{reply}"
    yield "done", {"reply": reply}
