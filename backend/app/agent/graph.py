"""Genie's steps, connected with LangGraph.

    think -> use_tools -> think -> ... -> reply
                 |
                 | the order preview is ready
                 v
            ask_user -> wait_for_answer -> place_order
                              |
                              | anything other than a plain yes
                              v
                            think

The AI decides only what happens in `think`. It never gets the place_order tool:
our code places the order, and only after the user says yes.
"""

import json
import logging
import operator
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Annotated, Any, Literal, TypedDict

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph
from langgraph.runtime import Runtime
from langgraph.types import interrupt

from app.agent.consent import is_yes
from app.agent.llm import ask_model
from app.agent.prompts import (
    INSTRUCTIONS,
    write_cart_question,
    write_next_order,
    write_order_placed,
    write_correction,
    write_questions,
)
from app.agent.reply_check import find_problems, list_tools_that_worked
from app.agent.tools import (
    ADD_TO_CART,
    CANCEL_ORDER,
    PLACE_ORDER,
    SAVE_ALLERGY,
    SEARCH,
    Tools,
)
from app.core.tracing import Trace

logger = logging.getLogger(__name__)

MAX_TOOL_CALLS = 8  # for each message from the user
MAX_USER_MESSAGES = 10  # how far back the AI can look


class State(TypedDict):
    """Remembered between messages, in Postgres."""

    messages: Annotated[list[dict[str, Any]], operator.add]  # new ones are added to the end
    tool_calls_used: int
    preview: dict[str, Any] | None  # the order that waits for a yes
    questions: list[str]  # what the user still has to say yes to
    cart_question: dict[str, str] | None  # the dish that would empty the cart, and the question
    next_dish: str | None  # a dish from another restaurant, for a second order
    goes_on: bool  # the order is placed, and the second one comes next
    may_replace_with: str | None  # the dish that the last message asked about
    avoid: list[str]  # allergens mentioned in this chat, such as a friend's


@dataclass
class Context:
    """Needed for this message only. Never saved, because the tools hold the token."""

    tools: Tools
    about_user: str
    trace: Trace
    read_about_user: Callable[[], Awaitable[str]]  # reads the cart, profile and orders again


Genie = CompiledStateGraph[State, Context]
Run = Runtime[Context]


def new_message(text: str, last_question: dict[str, str] | None = None) -> dict[str, Any]:
    """The changes to make when the user sends a message.

    last_question is what we just asked about the cart. This message is the answer to it.
    """
    return {
        "messages": [{"role": "user", "content": text}],
        "tool_calls_used": 0,
        "preview": None,
        "questions": [],
        "cart_question": None,
        "may_replace_with": last_question["dish_id"] if last_question else None,
    }


# ---------- The steps ----------


async def think(state: State, runtime: Run) -> dict[str, Any]:
    """Ask the AI what to do next: use tools, or reply to the user."""
    may_use_tools = state["tool_calls_used"] < MAX_TOOL_CALLS
    reply = await ask_model(
        instructions=INSTRUCTIONS,
        about_user=runtime.context.about_user,
        messages=recent_messages(state["messages"]),
        tools=await runtime.context.tools.list_for_model(),
        trace=runtime.context.trace,
        may_use_tools=may_use_tools,
    )

    message: dict[str, Any] = {"role": "assistant", "content": reply.content or ""}
    if reply.tool_calls and may_use_tools:
        message["tool_calls"] = [
            {
                "id": call.id,
                "type": "function",
                "function": {
                    "name": call.function.name,
                    "arguments": call.function.arguments,
                },
            }
            for call in reply.tool_calls
        ]
        return {"messages": [message]}

    # The user sees the reply only now, after our check.
    message["content"] = await check_reply(message["content"], state, runtime)
    runtime.stream_writer(("token", {"text": message["content"]}))
    return {"messages": [message]}


async def check_reply(text: str, state: State, runtime: Run) -> str:
    """If something in the reply looks wrong, let the AI correct it once."""
    known_text = runtime.context.about_user + json.dumps(state["messages"], ensure_ascii=False)
    worked = list_tools_that_worked(state["messages"])
    said = [item["content"] for item in state["messages"] if item["role"] == "assistant"]
    last_reply = next((words for words in reversed(said) if words), "")
    problems = find_problems(text, last_reply, known_text, worked)
    if problems:
        logger.warning("Genie corrects its reply: %s", " ".join(problems))
        correction = [
            {"role": "assistant", "content": text},
            {"role": "user", "content": write_correction(problems)},
        ]
        reply = await ask_model(
            instructions=INSTRUCTIONS,
            about_user=runtime.context.about_user,
            messages=recent_messages(state["messages"]) + correction,
            tools=await runtime.context.tools.list_for_model(),
            trace=runtime.context.trace,
            may_use_tools=False,  # only the words may change now
        )
        text = reply.content or ""
        # A correct sum can still look wrong, for example "₹385 left" without the other prices.
        # So we show the second reply in any case, and only log it.
        problems = find_problems(text, last_reply, known_text, worked)
        if problems:
            logger.warning("Still in the second reply: %s", " ".join(problems))
    return text or "Sorry, I couldn't finish that. Could you say it another way?"


async def use_tools(state: State, runtime: Run) -> dict[str, Any]:
    """Run the tools that the AI asked for, one after the other."""
    results = []
    preview = None
    cart_question = None
    next_dish = state.get("next_dish")
    avoid = state.get("avoid") or []
    used = state["tool_calls_used"]
    something_changed = False

    for call in state["messages"][-1]["tool_calls"]:
        name, inputs = call["function"]["name"], call["function"]["arguments"]
        if used >= MAX_TOOL_CALLS:
            answer = "TOO_MANY_CALLS: Reply to the user with what you have."
        elif cart_question:
            answer = "SKIPPED: The user must answer the question about the cart first."
        else:
            used += 1
            runtime.stream_writer(("tool_start", {"tool": name, "inputs": inputs}))
            result = await runtime.context.tools.call_for_model(
                name, inputs, state.get("may_replace_with"), avoid
            )
            if result.ok and name in (SEARCH, ADD_TO_CART):
                # Remember new ones, so the AI can't forget them in a later search.
                avoid = sorted({*avoid, *json.loads(inputs).get("exclude_allergens", [])})
            if result.ok and name in (ADD_TO_CART, SAVE_ALLERGY, CANCEL_ORDER):
                something_changed = True
            event = {"tool": name, "ok": result.ok, "error": result.error}
            if result.ok and name == SEARCH:
                # The app shows restaurant cards or dish cards, whichever the user asked for.
                if json.loads(inputs).get("show") == "restaurants":
                    event["restaurants"] = result.data["restaurants"]
                else:
                    event["dishes"] = list_dish_cards(result.data)
                # The Add button sends these too, so an allergy from the chat isn't lost.
                event["exclude_allergens"] = avoid
            runtime.stream_writer(("tool_end", event))
            for_ai = {key: value for key, value in result.data.items() if key != "address"}
            answer = result.error or json.dumps(for_ai, ensure_ascii=False)

            if result.error.startswith("CART_RESTAURANT_CONFLICT"):
                preview = None
                cart_question = {
                    "dish_id": json.loads(inputs)["dish_id"].upper(),
                    "text": write_cart_question(result.error),
                }
                next_dish = cart_question["dish_id"]
            if result.ok and name == ADD_TO_CART:
                if json.loads(inputs)["dish_id"].upper() == next_dish:
                    next_dish = None  # it's in the cart now
                preview = None  # an earlier preview no longer matches the cart
                runtime.stream_writer(("cart_updated", result.data))
            if result.ok and name == SAVE_ALLERGY:
                preview = None  # a dish in it may be unsafe now
                runtime.stream_writer(("profile_updated", result.data))
            if result.ok and name == "preview_order":
                preview = result.data
                # The AI doesn't need the address or the confirmation id.
                answer = "The app is now showing the order and asking the user to confirm."
        results.append({"role": "tool", "tool_call_id": call["id"], "content": answer})

    if something_changed and not preview and not cart_question:  # the AI is asked again next
        runtime.context.about_user = await runtime.context.read_about_user()

    return {
        "messages": results,
        "tool_calls_used": used,
        "preview": preview,
        "questions": write_questions(preview) if preview else [],
        "cart_question": cart_question,
        "next_dish": next_dish,
        "avoid": avoid,
    }


async def ask_about_cart(state: State, runtime: Run) -> dict[str, Any]:
    """Ask before emptying the cart. The page shows this with three buttons."""
    text = state["cart_question"]["text"]
    runtime.stream_writer(("token", {"text": text}))
    runtime.stream_writer(("cart_question", {"question": text}))
    return {"messages": [{"role": "assistant", "content": text}]}


async def ask_user(state: State, runtime: Run) -> dict[str, Any]:
    """Show the next question. Our code writes it, so the price is always right."""
    question = state["questions"][0]
    event = {"question": question, "preview": state["preview"]}
    runtime.stream_writer(("token", {"text": question}))
    runtime.stream_writer(("confirmation_required", event))
    # The AI reads the saved messages later, so leave the address out of them.
    # The user still sees it: run_genie shows them the question itself.
    address = f"**Address:** {state['preview']['address']}"
    saved = question.replace(address, "**Address:** the one in the profile")
    return {"messages": [{"role": "assistant", "content": saved}]}


async def wait_for_answer(state: State) -> dict[str, Any]:
    """Stop here until the user replies. This can take minutes, or never happen.

    interrupt() saves everything and ends the run. With the user's next message,
    this step starts again and interrupt() returns that message.
    """
    answer = interrupt("Waiting for the user")
    if is_yes(answer):
        return {
            "messages": [{"role": "user", "content": answer}],
            "questions": state["questions"][1:],  # this one is answered
        }
    return new_message(answer)  # not a plain yes, so forget the preview


async def place_order(state: State, runtime: Run) -> dict[str, Any]:
    """The user said yes to every question, so our code places the order."""
    preview = state["preview"]
    inputs = {
        "confirmation_id": preview["confirmation_id"],
        "acknowledgements": preview["required_acknowledgements"],
    }
    runtime.stream_writer(("tool_start", {"tool": PLACE_ORDER, "inputs": "{}"}))
    result = await runtime.context.tools.call(PLACE_ORDER, inputs)
    event = {"tool": PLACE_ORDER, "ok": result.ok, "error": result.error}
    runtime.stream_writer(("tool_end", event))

    if result.ok:
        runtime.stream_writer(("order_placed", result.data))
        text = write_order_placed(result.data)
    else:
        reason = result.error.split(": ", maxsplit=1)[-1]  # without the error code
        text = f"There was a problem with this order. {reason}"
    runtime.stream_writer(("token", {"text": text}))
    messages = [{"role": "assistant", "content": text}]

    next_dish = state.get("next_dish") if result.ok else None
    if next_dish:  # tell the AI to go on with the second order
        runtime.stream_writer(("token", {"text": "\n\n"}))
        messages.append({"role": "user", "content": write_next_order(next_dish)})
        runtime.context.about_user = await runtime.context.read_about_user()
    return {
        "messages": messages,
        "preview": None,
        "tool_calls_used": 0,
        "next_dish": None,
        "goes_on": next_dish is not None,
    }


def list_dish_cards(search: dict[str, Any]) -> list[dict[str, Any]]:
    """The dishes a search found. The app shows a few of them as cards with an Add button."""
    cards = []
    for result in search["restaurants"]:
        for dish in result["top_dishes"]:
            cards.append(
                {
                    "id": dish["id"],
                    "name": dish["name"],
                    "restaurant_name": result["restaurant"]["name"],
                    "price": dish["price"],
                    "veg_type": dish["veg_type"],
                    "spice_level": dish["spice_level"],
                    "eta_minutes": dish["eta_minutes"],
                }
            )
    return cards


# ---------- Which step comes next ----------


def after_think(state: State) -> Literal["use_tools", "__end__"]:
    return "use_tools" if state["messages"][-1].get("tool_calls") else END


def after_tools(state: State) -> Literal["ask_about_cart", "ask_user", "think"]:
    if state["cart_question"]:
        return "ask_about_cart"
    return "ask_user" if state["preview"] else "think"


def after_answer(state: State) -> Literal["think", "ask_user", "place_order"]:
    if state["preview"] is None:
        return "think"
    return "ask_user" if state["questions"] else "place_order"


def after_order(state: State) -> Literal["think", "__end__"]:
    return "think" if state["goes_on"] else END


def build_genie(memory: BaseCheckpointSaver | None) -> Genie:
    graph = StateGraph(State, context_schema=Context)
    for step in (think, use_tools, ask_about_cart, ask_user, wait_for_answer, place_order):
        graph.add_node(step.__name__, step)
    graph.add_edge(START, "think")
    graph.add_conditional_edges("think", after_think)
    graph.add_conditional_edges("use_tools", after_tools)
    graph.add_edge("ask_about_cart", END)  # the next message is the answer
    graph.add_edge("ask_user", "wait_for_answer")
    graph.add_conditional_edges("wait_for_answer", after_answer)
    graph.add_conditional_edges("place_order", after_order)
    return graph.compile(checkpointer=memory)


def recent_messages(messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The latest part of the conversation, to keep each request small and cheap."""
    starts = [i for i, message in enumerate(messages) if message["role"] == "user"]
    recent = messages[starts[-MAX_USER_MESSAGES:][0] :]
    # If the user closed the page while a tool was running, its result is missing.
    # AI models refuse such a conversation, so leave those requests out.
    answered = {message.get("tool_call_id") for message in recent}
    return [
        message
        for message in recent
        if all(call["id"] in answered for call in message.get("tool_calls", []))
    ]
