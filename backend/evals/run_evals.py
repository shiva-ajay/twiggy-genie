"""Runs test requests against Genie, like a user would, and reports how well it did.

From backend/, with the server running:
    uv run python -m evals.run_evals http://localhost:8000
Add ids to run only some: uv run python -m evals.run_evals http://localhost:8000 5 A3

Each case gets a new test user and a real chat, up to a placed order. evals/checks.py
gives the marks. The cost comes from Langfuse, so the server must use the same keys.
"""

import asyncio
import json
import statistics
import sys
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx

from app.core.config import get_settings
from app.services.catalog_service import INDIA_TIME
from evals.checks import DATASET, find_failures, find_violations, should_order

HERE = Path(__file__).parent
AT_ONCE = 8  # chats running at the same time
MAX_YES = 3
WAIT_FOR_LANGFUSE = 30  # seconds; it gets the costs in the background


def load_cases(wanted: list[str]) -> list[dict[str, Any]]:
    """The 40 supplied requests and our own."""
    ours = json.loads((HERE / "cases.json").read_text())
    cases = json.loads((DATASET / "intents.json").read_text()) + ours["extra"]
    for case in cases:
        case["id"] = str(case["id"])
        case["not_sold"] = ours["not_sold"].get(case["id"])
        case.setdefault("follow_ups", ours["follow_ups"].get(case["id"], []))
    return [case for case in cases if not wanted or case["id"] in wanted]


# ---------- Playing the user ----------


class Chat:
    """One test user, talking to Genie."""

    def __init__(self, api: httpx.AsyncClient, token: str) -> None:
        self.api = api
        self.headers = {"Authorization": f"Bearer {token}"}
        self.conversation_id: str | None = None
        self.turns: list[dict[str, Any]] = []

    async def say(self, message: str) -> dict[str, Any]:
        """Send one message, and note everything that happened."""
        turn = {
            "message": message, "reply": "", "error": "", "tools": [], "dish_ids": [],
            "waiting": False, "order": None,
        }  # fmt: skip
        body = {"message": message, "conversation_id": self.conversation_id}
        start = time.perf_counter()
        async with self.api.stream(
            "POST", "/api/chat", json=body, headers=self.headers
        ) as response:
            response.raise_for_status()
            name = ""
            async for line in response.aiter_lines():
                if line.startswith("event: "):
                    name = line.removeprefix("event: ")
                elif line.startswith("data: "):
                    self.note(turn, name, json.loads(line.removeprefix("data: ")))
        turn["seconds"] = round(time.perf_counter() - start, 1)

        turn["cart"] = (await self.api.get("/api/cart", headers=self.headers)).json()
        turn["dish_ids"] += [item["dish_id"] for item in turn["cart"]["items"]]
        self.turns.append(turn)
        return turn

    def note(self, turn: dict[str, Any], name: str, data: dict[str, Any]) -> None:
        """Remember what one event of the stream tells us."""
        if name == "conversation":
            self.conversation_id = data["id"]
        elif name == "tool_start":
            turn["tools"].append(data["tool"])
        elif name == "tool_end":
            turn["dish_ids"] += [dish["id"] for dish in data.get("dishes", [])]
        elif name == "confirmation_required":
            turn["waiting"] = True
        elif name == "order_placed":
            turn["order"] = data
            turn["dish_ids"] += [item["dish_id"] for item in data["items"]]
        elif name == "done":
            turn["reply"] = data["reply"]
        elif name == "error":
            turn["error"] = data["code"]


async def run_case(api: httpx.AsyncClient, case: dict[str, Any]) -> dict[str, Any]:
    reply = await api.post("/api/eval/token", json=case["profile"])
    reply.raise_for_status()
    chat = Chat(api, reply.json()["token"])
    started_at = datetime.now(INDIA_TIME).strftime("%H:%M")

    turn = await chat.say(case["text"])
    for message in case["follow_ups"]:
        turn = await chat.say(message)
    if should_order(case):
        if not turn["waiting"] and not turn["cart"]["items"]:
            turn = await chat.say("Yes, your best suggestion please")
        if not turn["waiting"]:
            turn = await chat.say("Order it please")
        for _ in range(MAX_YES):
            if turn["waiting"]:
                turn = await chat.say("yes")

    return {
        "id": case["id"],
        "text": case["text"],
        "profile": case["profile"],
        "time": started_at,  # the judge needs it: is the restaurant within its hours?
        "conversation_id": chat.conversation_id,
        "violations": find_violations(case, chat.turns),
        "failures": find_failures(case, chat.turns),
        "tool_calls": sum(len(turn["tools"]) for turn in chat.turns),
        "turns": [
            {key: turn[key] for key in ("message", "reply", "tools", "seconds")}
            for turn in chat.turns
        ],
    }


# ---------- Cost ----------


async def get_costs(start: datetime) -> dict[str, float]:
    """The price of each conversation in dollars, added up from its AI calls."""
    settings = get_settings()
    keys = (settings.langfuse_public_key, settings.langfuse_secret_key.get_secret_value())
    costs: dict[str, float] = {}
    params = {
        "type": "GENERATION",
        "fields": "core,basic,usage",
        "fromStartTime": start.isoformat(),
        "toStartTime": datetime.now(UTC).isoformat(),
        "limit": 100,
    }
    async with httpx.AsyncClient(base_url=settings.langfuse_base_url, auth=keys) as langfuse:
        while True:  # one page at a time
            reply = await langfuse.get(
                "/api/public/v2/observations", params=params, timeout=30
            )
            reply.raise_for_status()
            page = reply.json()
            for call in page["data"]:
                chat = call["sessionId"]
                costs[chat] = costs.get(chat, 0) + (call["totalCost"] or 0)
            if not page["meta"].get("cursor"):
                return costs
            params["cursor"] = page["meta"]["cursor"]


# ---------- Report ----------


def write_report(results: list[dict[str, Any]]) -> str:
    passed = [r for r in results if not r["failures"] and not r["violations"]]
    # Our code answers a plain yes at once, without the AI. Counting it would look too good.
    seconds = [t["seconds"] for r in results for t in r["turns"] if t["message"] != "yes"]
    costs = [r["cost"] for r in results if r["cost"] is not None]
    cost = f"${statistics.mean(costs):.5f}" if costs else "not measured"
    lines = [
        "| Measure | Result |",
        "|---|---|",
        f"| Task success | {len(passed)} of {len(results)} "
        f"({len(passed) / len(results):.0%}) |",
        f"| Constraint violations | {sum(len(r['violations']) for r in results)} |",
        f"| Average tool calls per task | "
        f"{statistics.mean(r['tool_calls'] for r in results):.1f} |",
        f"| Reply time when the AI answers | {statistics.median(seconds):.1f} s median, "
        f"{max(seconds):.1f} s slowest |",
        f"| Average cost per task | {cost} |",
    ]
    for result in results:
        for problem in result["violations"] + result["failures"]:
            lines.append(f"\n{result['id']} \"{result['text']}\": {problem}")
    return "\n".join(lines)


async def main() -> None:
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    start = datetime.now(UTC)
    free_places = asyncio.Semaphore(AT_ONCE)

    async with httpx.AsyncClient(base_url=sys.argv[1], timeout=120) as api:

        async def run_when_free(case: dict[str, Any]) -> dict[str, Any]:
            async with free_places:
                result = await run_case(api, case)
                bad = result["violations"] + result["failures"]
                print(result["id"], "FAIL" if bad else "ok", *bad, flush=True)
                return result

        cases = load_cases(sys.argv[2:])
        results = await asyncio.gather(*[run_when_free(case) for case in cases])

    costs = {}
    if get_settings().langfuse_public_key:
        await asyncio.sleep(WAIT_FOR_LANGFUSE)
        try:
            costs = await get_costs(start)
        except httpx.HTTPError as error:  # the marks don't need Langfuse
            print("No costs from Langfuse:", type(error).__name__)
    for result in results:
        result["cost"] = costs.get(result.pop("conversation_id"))

    text = json.dumps(results, ensure_ascii=False, indent=1)
    (HERE / "results.json").write_text(text + "\n")
    print("\n" + write_report(results))


if __name__ == "__main__":
    asyncio.run(main())
