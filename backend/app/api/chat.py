import json
import uuid
from collections.abc import AsyncIterator

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse

from app.api.deps import CurrentToken, CurrentUser, Session, limit_chat
from app.core.tracing import Trace
from app.schemas.chat import ChatInput, ConversationOutput, ConversationSummary
from app.services import chat_service, user_service
from app.services.chat_service import Event

router = APIRouter(prefix="/api", tags=["chat"])


async def as_sse(events: AsyncIterator[Event]) -> AsyncIterator[str]:
    """Write events in the SSE format, which browsers can read while it arrives."""
    async for name, data in events:
        yield f"event: {name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@router.post("/chat", dependencies=[Depends(limit_chat)])
async def chat(
    data: ChatInput, user: CurrentUser, token: CurrentToken, session: Session, request: Request
) -> StreamingResponse:
    """Send a message to Genie. The reply arrives as a stream of events.

    conversation, token, tool_start, tool_end, cart_updated, confirmation_required,
    order_placed, then done or error. `done` holds the complete reply.
    """
    if data.conversation_id is None:
        conversation = await chat_service.create_conversation(session, user.id, data.message)
    else:
        conversation = await chat_service.get_conversation(
            session, user.id, data.conversation_id
        )
    profile = await user_service.get_profile(session, user)
    about_user = await chat_service.tell_genie_about_user(session, profile)
    await session.commit()  # frees the database connection while Genie thinks

    private = [profile.name, profile.phone, profile.address, user.email]
    trace = Trace(user.id, conversation.id, data.message, [text for text in private if text])
    events = chat_service.answer(
        request.app.state.genie, conversation.id, data.message, token, about_user, trace
    )
    # no-cache and no buffering: each event must reach the browser at once.
    headers = {"Cache-Control": "no-cache", "X-Accel-Buffering": "no"}
    return StreamingResponse(as_sse(events), media_type="text/event-stream", headers=headers)


@router.get("/conversations")
async def list_conversations(user: CurrentUser, session: Session) -> list[ConversationSummary]:
    """The user's latest conversations, newest first."""
    return await chat_service.list_conversations(session, user.id)


@router.get("/conversations/{conversation_id}")
async def read_conversation(
    conversation_id: uuid.UUID, user: CurrentUser, session: Session
) -> ConversationOutput:
    return await chat_service.read_conversation(session, user.id, conversation_id)
