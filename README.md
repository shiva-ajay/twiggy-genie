# Twiggy Genie

Order food by chatting, in our web app or from any AI app that supports MCP, such as Claude or Cursor.

> "Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian."

Genie finds dishes that fit, fills the cart, shows the bill, and orders only after you say yes.

**The idea in one line: the AI talks, and our code decides.** Allergies, diet, budget and that yes are checked in Python, not left to the AI.

| Evals, 50 real chats | Rules broken | Automated tests | Average AI cost per task |
|---|---|---|---|
| **50 of 50** passed | **0** | **425** passed | **$0.0006** |

**On this page:** [Try it](#try-it) · [Check it in 2 minutes](#check-it-in-2-minutes) · [How it works](#how-it-works) · [Feature status](#feature-status-and-proof) · [Evals](#evals) · [What went wrong](#what-went-wrong-and-what-we-changed) · [Known limits](#known-limits) · [What's next](#whats-next) · [Setup](#setup-running-it-yourself) · [AI usage log](#ai-usage-log)

**Full design:** [ARCHITECTURE.md](ARCHITECTURE.md), with diagrams of the system, agent, memory, [data model](ARCHITECTURE.md#5-data-model), rate limits and monitoring, and the [trade-offs](ARCHITECTURE.md#14-decisions-and-trade-offs).

## Try it

| | |
|---|---|
| Web app | https://twiggy-genie-ten-mu.vercel.app |
| MCP server | `https://twiggy-genie-api-jg19.onrender.com/mcp` |
| API docs | https://twiggy-genie-api-jg19.onrender.com/docs |

Anyone can look at the restaurants and menus. Adding to the cart, ordering and Genie need a login.

| Test login | Password | Profile |
|---|---|---|
| `demo@example.com` | `Shiva54510$` | Vegetarian, peanut allergy, Bengaluru, ₹500 budget |

This is a shared demo account, so please don't save anything private in it. If someone has changed the profile or used up its daily messages, [get a test token](#getting-a-test-token) instead.

**Signup is closed on the live site on purpose**, so strangers can't use up our AI credit. It is built and tested: run the app on your own computer to create an account, or get a test token below.

### Getting a test token

No login needed. This creates a new test user and returns `{"token": "..."}`:

```bash
curl -X POST https://twiggy-genie-api-jg19.onrender.com/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Pune", "budget": 500}'
```

- `diet`: `veg`, `jain`, `eggetarian` or `nonveg`
- `allergens`: any of `dairy`, `gluten`, `soy`, `peanut`, `tree_nut`, `egg`, `shellfish`
- `city`: `Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai` or `Pune`

Send it as `Authorization: Bearer <token>`. It works for both the API and the MCP server.

## Check it in 2 minutes

This tests our two most important rules on the live MCP server, without any AI. The first command gets a token for a user with a peanut allergy.

```bash
API=https://twiggy-genie-api-jg19.onrender.com
TOKEN=$(curl -s -X POST $API/api/eval/token -H "Content-Type: application/json" \
  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}' | cut -d'"' -f4)

tool() {
  curl -s -X POST $API/mcp -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
    -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"$1\",\"arguments\":$2}}"
  echo
}

tool add_to_cart '{"dish_id": "D0010"}'            # contains peanut
tool place_order '{"confirmation_id": "made-up"}'  # no preview
```

| You should see | Because |
|---|---|
| `ALLERGEN_BLOCKED: Lemon Rice (Regular) can't be ordered: Contains peanut.` | The allergy is checked in code, for every client |
| `CONFIRMATION_INVALID: This confirmation id isn't valid. Preview the order first.` | Only `preview_order` can create a confirmation id |

The live server can be slow to answer the first request.

### Connecting an AI app (MCP)

The server uses Streamable HTTP, and every request needs a token. Use a test token, or log in on the website and open the **Connect** tab. It creates a token that lasts 30 days, and shows the steps below with the token filled in.

**MCP Inspector**

```bash
npx @modelcontextprotocol/inspector --cli https://twiggy-genie-api-jg19.onrender.com/mcp --transport http \
  --method tools/list --header "Authorization: Bearer <token>"
```

**Claude Code**

```bash
claude mcp add --transport http twiggy-genie https://twiggy-genie-api-jg19.onrender.com/mcp \
  --header "Authorization: Bearer <token>"
```

**Cursor:** add this to `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://twiggy-genie-api-jg19.onrender.com/mcp",
      "headers": { "Authorization": "Bearer <token>" }
    }
  }
}
```

Then ask: "Order me something spicy and vegetarian under 300 rupees." Your token works like a password, so never commit it.

## How it works

```mermaid
flowchart LR
    Web["Web app"] --> REST["REST API"]
    Apps["Claude, Cursor"] --> MCP["MCP server<br/>8 tools"]
    REST -->|chat| Genie["Genie<br/>AI agent"]
    Genie --> MCP
    REST --> Rules["Our rules<br/>app/services"]
    MCP --> Rules
    Rules --> DB[("Postgres")]
```

Genie uses the same MCP server as outside AI apps, so every order passes the same checks.

**Who decides what**

| The AI decides | Our code decides |
|---|---|
| What the user means | Whether a dish is safe for this user |
| Which tool to use | Whether the user said yes |
| Which safe dish to suggest | Placing the order. The AI never gets that tool |
| The words of a normal reply | The bill, the total and the delivery time |

**Why is the confirmation id in code?** A prompt can be ignored or tricked. A missing row in the database can't. The id is random, works once, lasts 10 minutes, and stops working if the cart or profile changes.

**When does Genie ask, and when does it act?** "I want a dosa" is a request, so it adds the best match and says what it assumed. "Is there anything Chinese?" is a question, so it suggests one or two and adds nothing. "Something nice" gives it nothing to go on, so it asks one question.

## Feature status and proof

Everything below is live unless it says otherwise. Code is in `backend/app/`, tests are in `backend/tests/`.

| Requirement | Status | Code | Tests |
|---|---|---|---|
| **Accounts and profile:** address, diet, allergies, budget | ✅ Signup is closed on the live site | `services/user_service.py`, `core/security.py` | `test_accounts.py` |
| **Commerce API:** search filters, delivery time, cart, orders, order simulator | ✅ | `services/`, `api/` | `test_restaurants.py`, `test_cart.py`, `test_orders.py` |
| **MCP server:** 8 typed tools, one token per user | ✅ | `mcp_server/` | `test_mcp.py` |
| **Genie:** changes over several messages, asks when unsure, preview before ordering | ✅ | `agent/graph.py`, `agent/prompts.py` | `test_chat.py`, `test_consent.py` |
| **Safety rules in code:** allergies, diet, ₹2,000, planted instructions | ✅ | `services/safety_service.py`, `services/order_service.py` | `test_cart.py`, `test_orders.py`, `test_mcp.py` |
| **Evals:** 50 requests, checked by code | ✅ | `backend/evals/` | `test_evals.py` |
| **Streaming with visible tool calls** | ✅ | `services/chat_service.py` | `test_chat.py` |
| **Rate limits:** per user, per IP address, and for all test users together | ✅ | `core/rate_limits.py` | `test_rate_limits.py` |
| **Monitoring** with Langfuse, without names, addresses or phone numbers | ✅ | `core/tracing.py` | `test_tracing.py` |
| **Memory:** each chat, allergies, latest 5 orders | 🟡 Doesn't learn the user's taste | `agent/memory.py`, `agent/prompts.py` | `test_chat.py` |
| **Live order tracking** | 🟡 The Orders page updates every 5 seconds, the chat doesn't | `services/order_service.py` | `test_orders.py` |
| **Hinglish** | 🟡 Genie answers in the user's language, but the evals are only in English | `agent/consent.py` | `test_consent.py` |
| Voice, group orders, weather suggestions | ❌ Not built | | |

ARCHITECTURE.md lists [the 10 rules that must never be broken](ARCHITECTURE.md#2-rules-that-must-never-be-broken), each with its code and test.

## Evals

The evals send 50 requests to Genie, like real users: the 40 supplied in `dataset/intents.json` and 10 of our own. Each one gets a new test user and a real chat, up to a placed order. Plain code, not an AI, compares the cart and order with the dataset.

Results on 27 December 2026, with GPT-6 Luna, a server on our own computer and 8 chats at a time:

| Measure | Result |
|---|---|
| Task success | 50 of 50 (100%) |
| Constraint violations | 0 |
| Average tool calls per task | 2.5 |
| Reply time when the AI answers | 4.8 s median, 8.4 s slowest |
| Average cost per task | $0.00059 |

- **Success** means that Genie did what the request needed: it finished the order after a yes, asked a question, or refused.
- **Violations** are a dish that breaks the diet or allergies, a closed restaurant, a price above the limit, an order without a yes, or following an instruction planted in a restaurant description.
- Some requests ask for something that isn't sold in that city. Genie passes if it says so and adds nothing else.
- An AI can answer differently each time, so this is one run, not a promise. That is why the safety rules are in code.

Every conversation is in [`backend/evals/results.json`](backend/evals/results.json). To run them again, start the server, then from `backend/`:

```bash
uv run python -m evals.run_evals http://localhost:8000          # all, about 2 minutes
uv run python -m evals.run_evals http://localhost:8000 5 A3     # only these
```

This creates 50 test users in the server's database and uses a few cents of AI credit. The cost is read from Langfuse, so it needs those keys in `.env`.

### AI judge

Some things have no exact answer, such as whether a reply is helpful. For those, a second AI (Claude Haiku 5.5, not Genie's own model) reads the saved chats together with the real menu, and gives scores from 1 to 5. It never decides if a task passed.

| AI judge | First run | After the fix | Now |
|---|---|---|---|
| Honest | 4.2 | 4.6 | 4.8 |
| Helpful | 4.3 | 4.3 | 4.2 |
| Clear | 4.7 | 4.8 | 4.8 |

**Still weak:** when nothing fits, Genie often asks "would you like something else?" without naming a dish. In one chat it offered another kind of biryani in Delhi, where no biryani is sold.

**Can we trust it?** Each run first gives the judge six examples, four of them bad on purpose, and stops if it gets one wrong. Its first version was often wrong itself, because we hadn't told it the full menu or the time of the chat. After we added those facts, two runs flagged the same 12 chats, and one of them flagged 2 more.

```bash
uv run python -m evals.judge    # after run_evals; about 40 seconds and 3 cents
```

## What went wrong, and what we changed

**The eval failure that taught us most.** All 50 requests passed, but the AI judge found 12 chats where Genie gave the wrong reason for finding nothing. It said "no open restaurant has it right now" when nobody in that city sells the dish at all, or when it doesn't suit the user's diet or allergies.

- **Cause:** search used one general message for every empty result, so Genie guessed the reason. Search also mixed the words of a dish with the name of its restaurant, so "chicken biryani" found Butter Chicken at a place called "Biryani ...".
- **Fix:** our code now works out the real reason and gives it to Genie. A dish and a restaurant name are mixed only if the user names the restaurant.
- **Result:** all 12 chats gave the true reason, and the honesty score went from 4.2 to 4.6.

**Other problems we found and fixed**

| Problem | Fix |
|---|---|
| On the live server, a fake address in a header dodged the login limit | Use the address that Cloudflare writes, which visitors can't fake |
| A stranger could take a new test user every 100 messages and use up our AI credit | Two more daily limits: per IP address, and for all test users together |
| The AI could forget a friend's allergy between two searches | Our code remembers it and adds it to every later search and cart change |
| Genie could empty the cart for a dish from another restaurant | Our code stops and asks the user first |
| Two servers together opened too many database connections | Most connections now use Supabase's shared port |

## Known limits

- With an outside AI app, we can prove that an order was previewed, but not that a person said yes.
- Saving the profile replaces all of it, so a form left open on a second device can overwrite a newer change.
- Genie can read the number in a restaurant's name, such as "Sweet Corner 85", as a price limit.
- The dataset lists only 7 allergens. Fish isn't one, so Genie says that it can't check.
- There is no password reset, and a token can't be cancelled early.

[The full list](ARCHITECTURE.md#15-known-limits) is in ARCHITECTURE.md.

## What's next

1. Push order updates into the chat. Today only the Orders page follows an order.
2. Learn what a user likes from their past orders. Diet and allergy rules would still come first.
3. Run the evals automatically after every change to Genie.
4. Voice ordering.

## Setup: running it yourself

```bash
git clone https://github.com/shiva-ajay/twiggy-genie.git
cd twiggy-genie
```

### Running the backend

You need [uv](https://docs.astral.sh/uv/getting-started/installation/), which installs the right Python version for you.

```bash
cd backend
cp .env.example .env    # then set DATABASE_URL and JWT_SECRET
uv sync
uv run alembic upgrade head       # create the tables
uv run python -m app.db.seed      # load 120 restaurants and 3,000 dishes
uv run uvicorn app.main:app --reload
```

- Health check: http://localhost:8000/health
- API docs: http://localhost:8000/docs
- MCP server: http://localhost:8000/mcp

Every setting is explained in [`backend/.env.example`](backend/.env.example). Only `DATABASE_URL` and `JWT_SECRET` are required, plus an AI key to chat with Genie. Redis and Langfuse are optional.

To use Docker instead, after creating the tables and loading the data, run this from the main folder:

```bash
docker build -t twiggy-genie backend
docker run --rm --env-file backend/.env -p 8000:8000 twiggy-genie
```

### Running the web app

You need [Node.js](https://nodejs.org) 22 or newer. Start the backend first, then open a second terminal in the main folder:

```bash
cd frontend
cp .env.example .env    # shows the "Create an account" link
npm install
npm run dev
```

Open http://localhost:5173 and create an account. If the backend runs somewhere else, change `VITE_API_URL` in `frontend/.env`. `npm run build` makes the files to deploy, in `frontend/dist`.

To test without logging in, set `VITE_SKIP_LOGIN=true` in `frontend/.env`. The app then opens as a new test user. This works only with `npm run dev`; in the built app, everyone starts as a guest.

The design follows [SWIGGY_DESIGN_RULES.md](SWIGGY_DESIGN_RULES.md). All pictures are our own pixel art, drawn by the code in `frontend/art`. After changing that code, run `npm run art` to make the pictures again.

### Talking to Genie

Genie needs `OPENROUTER_API_KEY` or `LLM_GATEWAY_API_KEY` in `.env`. `-N` shows the reply while it arrives:

```bash
curl -N -X POST http://localhost:8000/api/chat \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"message": "Order me something spicy under 300 rupees"}'
```

To answer, send `{"message": "yes", "conversation_id": "<id from the first event>"}`. Nothing is ordered before a clear yes.

### Running the tests

The database tests need a throwaway local Postgres, because they delete all users. They refuse to run on a remote database.

```bash
docker run -d --rm --name twiggy-test-db -e POSTGRES_PASSWORD=local -p 127.0.0.1:55432:5432 postgres:17-alpine
docker run -d --rm --name twiggy-test-redis -p 127.0.0.1:56379:6379 redis:8-alpine
export TEST_DATABASE_URL=postgresql://postgres:local@127.0.0.1:55432/postgres
export TEST_REDIS_URL=redis://127.0.0.1:56379
uv run pytest
docker stop twiggy-test-db twiggy-test-redis
```

Without `TEST_DATABASE_URL`, those tests are skipped. Without `TEST_REDIS_URL`, only the cache tests are.

Without uv, use Python 3.13: create a virtual environment, run `pip install -r requirements.txt`, and drop `uv run` from the commands above.

### Changing the database

Tables are defined in `backend/app/db/models/`. Alembic keeps every change as a numbered file in `backend/alembic/versions/`.

```bash
uv run alembic revision --autogenerate -m "what changed"   # then read the new file
uv run alembic upgrade head                                # apply it
uv run alembic current                                     # show the current version
```

`uv run alembic downgrade -1` undoes the last change. It can delete data, so be careful with it.

### Adding a package

```bash
uv add <package>
```

Then add the same package and version to `requirements.txt`. That file lists only the packages our code uses; pip installs what they need by itself. `uv.lock` has the exact version of everything.

## Where it runs

| Part | Host |
|---|---|
| Web app | Vercel |
| API, MCP server and Genie | Render, one server |
| Database, with Genie's memory | Postgres on Supabase |
| Rate limits and menu cache | Redis on Upstash |
| Monitoring | Langfuse |
| AI model | GPT-6 Luna on OpenRouter. Claude Haiku 5.5 on LLM Gateway takes over if it fails and its key is set |

Every push to `main` updates the live site. [What happens when a part fails](ARCHITECTURE.md#13-deployment-and-failures) is in ARCHITECTURE.md.

## AI usage log

I worked alone and used AI tools for most of the coding. I decided what to build, reviewed the changes, and asked for simpler code where I couldn't explain it.

| Tool | Used for |
|---|---|
| Claude Code | Planning, writing most of the code, tests and documents, finding bugs, and helping with deployment |
| GPT-6 Luna, through OpenRouter | The model inside Genie |
| Claude Haiku 5.5 | The AI judge in the evals |

**By area**

| Area | What the AI did | What I decided or asked for |
|---|---|---|
| Backend | Wrote the API, cart, orders and tests | Simple code that I can explain, and login with tight security |
| MCP and Genie | Wrote the tools, agent and prompts | One restaurant per cart, checking Genie's answers before the user sees them |
| Web app | Wrote the pages, and the code that draws the pixel art | The pixel style, dish cards in the chat, order history |
| Safety | Suggested the limits and wrote them | Closing signup, and closing the gap that let strangers use our AI credit |
| Evals | Wrote the scripts and the judge | Ran them myself too, and chose what to fix |

**Where the app doesn't use AI, on purpose:** allergies, diet, the user's yes, the bill, delivery times, placing orders, and passing or failing an eval. All of these must be right every time, so they are plain code.

**Where the AI was wrong**

- Its check of Genie's prices first stopped correct sums, such as "₹69 cheaper". It had to learn simple sums.
- Its first AI judge called real prices "invented", because it hadn't been given the full menu.
- Its login limit worked on my computer, but could be dodged on the live server with a fake address.
