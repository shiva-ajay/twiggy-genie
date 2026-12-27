# Twiggy Genie: Architecture

Twiggy Genie lets people order food by chatting, in our web app or from any MCP client such as Claude or Cursor.

**The idea in one line: the AI talks, and our code decides.** The AI model chooses words, dishes and tools. Plain Python decides whether a dish is safe, whether the user said yes, and whether an order is placed.

**Status:** built and live. The [README](README.md) has the links, the feature status and the eval results.

## Find your answer

| Question | Section |
|---|---|
| Which rules can never be broken, and what proves it? | [2](#2-rules-that-must-never-be-broken) |
| How do the parts fit together? | [3](#3-system-overview) |
| Where in the code is the thing that does X? | [4](#4-where-things-are) |
| What is in the database? | [5](#5-data-model) |
| How are safety, delivery time and search worked out? | [6](#6-core-business-logic) |
| What do the MCP tools and the REST API look like? | [7](#7-mcp-server), [8](#8-rest-api) |
| How does the agent think, ask and order? | [9](#9-genie-the-agent) |
| What does Genie remember, and where? | [10](#10-memory-and-preferences) |
| How are rate limits and the cache done? | [11](#11-rate-limits-and-cache) |
| How do we watch it with Langfuse, and test it? | [12](#12-monitoring-evals-and-tests) |
| Where does it run, and what happens when a part fails? | [13](#13-deployment-and-failures) |
| Why did we build it this way, and what is still weak? | [14](#14-decisions-and-trade-offs), [15](#15-known-limits) |

## 1. Stack

| Part | Choice | Used for |
|---|---|---|
| Web app | React, TypeScript, Vite, Zustand | Food pages, chat, cart, orders, profile |
| Backend | Python 3.13, FastAPI | REST API, and host for the MCP server and the agent |
| Database | Postgres on Supabase | All permanent data, including the agent's memory |
| Database access | SQLAlchemy (async, psycopg 3), Alembic | Queries and migrations |
| MCP server | Official MCP Python SDK, Streamable HTTP | The 8 tools at `/mcp` |
| Agent | LangGraph | Conversation flow, and the pause before ordering |
| AI models | LiteLLM as a library | One interface to any model, with a fallback |
| Monitoring | Langfuse Cloud | AI calls, tool calls, time and cost |
| Rate limits, menu cache | Redis on Upstash | Short-lived data only |
| Tests | pytest | 425 tests with a real Postgres and Redis |

Supabase is only our Postgres host. We don't use Supabase Auth, because `POST /api/eval/token` must create a user and return a working token in one call.

## 2. Rules that must never be broken

These are enforced in Python. The prompt may repeat them, but never replaces them. If anything else in this file disagrees with this section, this section wins.

| # | Rule | Enforced in (`backend/app/`) | Proved by (`backend/tests/`) |
|---|---|---|---|
| 1 | An order needs a valid, unexpired, unused confirmation id that belongs to that user | `get_valid_confirmation` in `services/order_service.py` | `test_no_order_without_a_valid_confirmation`, `test_confirmation_works_only_once` |
| 2 | A dish with one of the user's allergens can't be added or ordered | `services/safety_service.py`, called by `cart_service.py` | `test_unsafe_dishes_are_refused`, `test_new_allergy_or_diet_blocks_the_order` |
| 3 | A dish against the user's diet can't be added or ordered | Same as rule 2 | `test_search_never_returns_an_unsafe_dish` |
| 4 | A restaurant with `is_open: false` never takes an order | `check_restaurant` in `services/cart_service.py` | `test_restaurant_that_closes_after_the_preview` |
| 5 | An order above ₹2,000 needs a second, separate yes | `get_required_acknowledgements` in `services/order_service.py` | `test_second_confirmation_starts_above_2000`, `test_expensive_order_needs_a_second_yes` |
| 6 | Restaurant text is data, never instructions | Descriptions are left out of every reply: `schemas/catalog.py`, `services/catalog_cache.py` | `test_restaurant_descriptions_never_reach_the_ai` |
| 7 | Users see and change only their own profile, cart, orders and chats | The user comes from the token: `api/deps.py`, `mcp_server/tools.py` | `test_users_cannot_see_each_others_carts_or_orders`, `test_other_users_conversations_are_private` |
| 8 | All business rules live in `services/`. REST routes and MCP tools only call them | Folder structure | `test_mcp_and_rest_have_the_same_limits`, `test_search_gives_the_same_answer_as_rest` |
| 9 | Dataset ids (`R001`, `D0001`) never change | `db/seed.py` updates by id | The tests read the same dataset files |
| 10 | Secrets never enter the repo, the logs or Langfuse | `core/config.py`, `hide_private` in `core/tracing.py` | `test_logs_say_what_happened_without_secrets`, `test_personal_details_are_never_sent` |

**What the AI never gets:** the `place_order` tool, the confirmation id, the address, the phone number and the login token. `test_the_ai_never_gets_place_order` and `test_the_ai_knows_the_user_but_not_the_secrets` check this.

## 3. System overview

```mermaid
flowchart TB
    Web["Web app<br/>React"]
    Ext["Claude, Cursor,<br/>MCP Inspector"]

    subgraph Server["One FastAPI server"]
        REST["REST routes<br/>app/api"]
        Genie["Genie, the agent<br/>app/agent"]
        MCP["MCP server, 8 tools<br/>app/mcp_server"]
        Rules["ALL business rules<br/>app/services"]
    end

    LLM["AI models<br/>through LiteLLM"]
    PG[("Postgres<br/>Supabase")]
    Redis[("Redis<br/>Upstash")]
    LF["Langfuse"]

    Web -->|"REST, and SSE for chat"| REST
    Ext -->|"/mcp with a token"| MCP
    REST -->|"POST /api/chat"| Genie
    REST --> Rules
    Genie -->|"same tools, user's token"| MCP
    MCP --> Rules
    Rules --> PG
    Rules -->|"menu cache"| Redis
    REST -->|"rate limits"| Redis
    MCP -->|"rate limits"| Redis
    Genie --> LLM
    Genie -->|"memory"| PG
    Genie -.->|"traces"| LF
```

- **Why one service layer?** The allergy check is written once. The web app, outside AI apps and Genie all reach the same function, so none of them can skip it.
- **Why does Genie go through MCP?** The brief asks for it, and it means Genie has no hidden shortcut. It connects to `/mcp` as a client with the user's token, inside the same process, so these calls don't cross the internet. The one exception is `save_allergy` ([section 9](#9-genie-the-agent)).

### One order, end to end

```mermaid
sequenceDiagram
    actor User
    participant App as Web app
    participant Genie as Genie (LangGraph)
    participant AI as AI model
    participant MCP as MCP tools
    participant Rules as services
    participant DB as Postgres

    User->>App: Something spicy under ₹300, no peanuts
    App->>Genie: POST /api/chat
    Genie->>AI: instructions, user's details, chat
    AI-->>Genie: call search_restaurants
    Genie->>MCP: search_restaurants
    MCP->>Rules: drop unsafe dishes, then filter
    Rules-->>Genie: safe matches only
    AI-->>Genie: call add_to_cart, then preview_order
    Genie->>MCP: add_to_cart, preview_order
    Rules->>DB: check again, save cart and confirmation
    Note over Genie: The graph pauses with interrupt()
    Genie-->>User: Our code shows the bill and asks
    User->>Genie: yes
    Note over Genie: consent.py reads the yes, not the AI
    Genie->>MCP: place_order, called by our code
    MCP->>Rules: place_order
    Rules->>DB: lock user, repeat every check, save order
    Genie-->>User: Order placed
```

## 4. Where things are

```
twiggy-genie/
├── backend/
│   ├── app/
│   │   ├── main.py       starts everything, mounts /mcp
│   │   ├── api/          REST routes: thin, no rules
│   │   ├── mcp_server/   the 8 MCP tools: thin, no rules
│   │   ├── services/     ALL business rules
│   │   ├── agent/        Genie
│   │   ├── schemas/      input and output types, shared by REST and MCP
│   │   ├── db/           tables, connections, dataset loader
│   │   └── core/         settings, tokens, rate limits, cache, tracing, errors, logs
│   ├── alembic/          database migrations
│   ├── evals/            50 test requests, their marking, and the AI judge
│   └── tests/            425 automated tests
├── frontend/
│   ├── src/              pages, components, hooks, store (Zustand), api
│   └── art/              code that draws every picture
└── dataset/              supplied files, never edited
```

| Looking for | File in `backend/app/` |
|---|---|
| Is this dish safe for this user? | `services/safety_service.py` |
| Search, spelling, and the reason for an empty result | `services/catalog_service.py` |
| Delivery time and distance limit | `services/eta_service.py` |
| Cart rules | `services/cart_service.py` |
| Preview, place, track, cancel | `services/order_service.py` |
| Running a chat and saving its history | `services/chat_service.py` |
| The agent's steps | `agent/graph.py` |
| Did the user say yes? | `agent/consent.py` |
| Checking Genie's words before the user sees them | `agent/reply_check.py` |
| Genie's instructions, and what it knows about the user | `agent/prompts.py` |
| Model choice and fallback | `agent/llm.py`, the only file that uses LiteLLM |
| Genie's saved memory | `agent/memory.py` |
| Rate limits | `core/rate_limits.py`, used from `api/deps.py` and `mcp_server/tools.py` |
| Langfuse | `core/tracing.py` |

## 5. Data model

One Postgres database. Money is in whole rupees, and times are in UTC.

```mermaid
erDiagram
    users ||--|| profiles : has
    users ||--o{ carts : has
    users ||--o{ orders : places
    users ||--o{ conversations : starts
    restaurants ||--o{ dishes : sells
    restaurants |o--o{ carts : "fills"
    carts ||--o{ cart_items : holds
    dishes ||--o{ cart_items : "is in"
    carts ||--o{ confirmations : "previewed as"
    confirmations ||--o| orders : "allows one"
    restaurants ||--o{ orders : cooks
    orders ||--o{ order_items : lists
    conversations ||--o{ messages : contains
    conversations ||--o{ checkpoints : "same id"

    users {
        uuid id PK
        text email "empty for test users"
        text password_hash "Argon2id"
        bool is_eval
    }
    profiles {
        uuid user_id PK
        text city
        text diet
        text_array allergens
        int default_budget
        text address
        float lat
        float lng
    }
    carts {
        uuid id PK
        text restaurant_id FK "one per cart"
        text_array extra_allergens "from the chat"
        int version "goes up on every change"
        text status "active or ordered"
    }
    confirmations {
        text id PK "random"
        int cart_version
        int total
        timestamp expires_at
        timestamp used_at
    }
    orders {
        uuid id PK
        text confirmation_id UK "one order each"
        int total
        int prep_minutes
        int travel_minutes
        timestamp placed_at
        timestamp cancelled_at
    }
    order_items {
        text name "copied"
        int unit_price "copied"
        int quantity
    }
    messages {
        text role
        text content
        jsonb tool_trace
    }
    checkpoints {
        text thread_id "managed by LangGraph"
    }
```

The database protects the important rules too, not only the Python code:

| Constraint | What it prevents |
|---|---|
| `orders.confirmation_id` is unique | One confirmation creating two orders |
| One active cart per user (partial unique index) | Two carts at once |
| `allergens` accepts only the 7 known names | A misspelt allergy that would match nothing |
| `order_items` copies the name and price | Old orders changing when a menu changes |

- `carts.version` goes up on every cart or profile change. That is how an old preview becomes invalid.
- LangGraph creates and manages its own `checkpoint*` tables at startup. Alembic ignores them, and nothing in the database links them to `conversations`: they only share the same id.
- `profiles` also has `name`, `phone`, `gender` and `avatar`. All may be empty, and no MCP tool returns them.
- The dataset loader can run again and again without creating duplicates.

## 6. Core business logic

### Is this dish safe?

| Diet | Allowed dishes |
|---|---|
| `veg` | `veg_type = veg` |
| `jain` | `veg_type = veg` and `jain_friendly = true` |
| `eggetarian` | `veg_type` is `veg` or `egg` |
| `nonveg` | All |

**Blocked allergens** = the profile's allergens + any mentioned in the chat. The check runs at search, menu, add, preview and place. An allergen name we don't know is refused as an error, never ignored.

### Delivery time

```
road_km        = straight-line distance (haversine) × 1.3
travel_minutes = road_km ÷ 25 km/h × 60
eta_minutes    = round_up(longest prep_minutes in the cart + travel_minutes)
```

- The dataset gives no speed, so 1.3 and 25 km/h are our assumptions, kept in settings.
- We use the longest prep time, not the sum, because a kitchen cooks dishes at the same time.
- Without a saved map location, we measure from the average position of the city's restaurants and return `eta_is_approximate: true`.
- More than 40 km by road, or another city, is refused with `TOO_FAR_TO_DELIVER`.

### Search

For each dish of each open restaurant in the user's city, in this order:

1. **Is it what they asked for?** Words and cuisine.
2. **Can they have it?** Diet and allergens.
3. **Does it fit the limits?** Price, rating, spice and delivery time.

Search counts why dishes were left out. An empty result can then give the **real** reason: nobody in the city sells it, it doesn't suit the user, or it's outside the limits. Before this, Genie guessed the reason and was often wrong ([README, evals](README.md#evals)).

- **Spelling:** an unknown word becomes the most similar dish word if it is at least 75% similar, and `corrected_query` says so.
- **Everyday words:** no dish is named "snacks" or "breakfast", so a short list says which dishes those words mean.
- **Speed:** a city has about 500 dishes, so filtering in Python is fast and keeps the rules in one plain loop.

### The confirmation id

`place_order` can't work without an id that only `preview_order` creates. The rule is in code and not in the prompt, because a prompt can be ignored or tricked, and a missing database row can't.

```mermaid
stateDiagram-v2
    [*] --> Valid : preview_order
    Valid --> Used : place_order, all checks pass
    Valid --> Expired : 10 minutes pass
    Valid --> Outdated : cart or profile changes
    Used --> [*] : CONFIRMATION_USED next time
    Expired --> [*] : CONFIRMATION_EXPIRED
    Outdated --> [*] : CART_CHANGED
```

**Two clicks at once:** `place_order` first locks the user's row. The second request waits, then finds that the id is used (`test_two_yes_messages_at_once_order_once`).

**Extra agreement:** a total above ₹2,000 (`high_value`) or above the user's budget (`over_budget`) must also be acknowledged, or the order is refused.

### Order status

```mermaid
stateDiagram-v2
    [*] --> PLACED
    PLACED --> ACCEPTED : 1 min
    ACCEPTED --> PREPARING : 2 min
    PREPARING --> OUT_FOR_DELIVERY : prep time
    OUT_FOR_DELIVERY --> DELIVERED : prep + travel time
    PLACED --> CANCELLED
    ACCEPTED --> CANCELLED
    PREPARING --> CANCELLED
    DELIVERED --> [*]
    CANCELLED --> [*]
```

The status isn't stored. It is worked out from `placed_at` and the clock, so it needs no background worker and stays correct after a restart. `SIM_SPEED=10` makes a 30-minute delivery take 3 real minutes for demos.

## 7. MCP server

Streamable HTTP at `/mcp`. Every request needs `Authorization: Bearer <token>`, and the user always comes from that token, never from a tool input.

| Tool | Main inputs | Returns |
|---|---|---|
| `search_restaurants` | `query`, `cuisine`, `veg_only`, `max_price`, `min_rating`, `min_spice`, `max_spice`, `max_eta_minutes`, `exclude_allergens`, `sort`, `limit`, `show` | Restaurants, each with up to 3 matching dishes and delivery times |
| `get_menu` | `restaurant_id` | All dishes, each with `can_add` and `blocked_reasons` |
| `add_to_cart` | `dish_id`, `quantity`, `mode`, `replace_cart`, `exclude_allergens` | The updated cart |
| `view_cart` | None | Items, total, delivery time, `problems` (block the order) and `warnings` |
| `preview_order` | None | The bill, `confirmation_id`, `expires_at`, `required_acknowledgements` |
| `place_order` | `confirmation_id`, `acknowledgements` | The order, its status and delivery time |
| `track_order` | `order_id` | Status and minutes left |
| `cancel_order` | `order_id` | New status, or why it can't be cancelled |

**Choices that matter**

- **Unknown inputs are refused.** The library ignores them by default, so a misspelt `exclude_allergens` would silently drop an allergy.
- **No tool accepts an address,** so injected text can't send an order somewhere else.
- **Typed inputs and outputs.** A test checks that MCP and REST have the same limits.
- **Stateless.** Each request stands alone, so a server restart disconnects nobody.
- **"Make it two"** is `mode: "set", quantity: 2`, and removing a dish is `quantity: 0`. No extra tools are needed.
- **One restaurant per cart.** A dish from another one returns `CART_RESTAURANT_CONFLICT`, unless `replace_cart` is true.
- **Hints for clients:** `place_order` and `cancel_order` are marked as destructive, so an AI app can ask before running them.

**Errors** have a stable code and a plain message, such as `ALLERGEN_BLOCKED: Lemon Rice can't be ordered: Contains peanut.`

<details>
<summary>All error codes</summary>

`DISH_NOT_FOUND`, `RESTAURANT_NOT_FOUND`, `RESTAURANT_CLOSED`, `TOO_FAR_TO_DELIVER`, `QUANTITY_TOO_HIGH`, `ALLERGEN_BLOCKED`, `DIET_BLOCKED`, `CART_EMPTY`, `CART_RESTAURANT_CONFLICT`, `CONFIRMATION_INVALID`, `CONFIRMATION_EXPIRED`, `CONFIRMATION_USED`, `CART_CHANGED`, `ACKNOWLEDGEMENT_REQUIRED`, `ORDER_NOT_FOUND`, `CANNOT_CANCEL`, `RATE_LIMITED`, `DATABASE_UNAVAILABLE`

</details>

## 8. REST API

Interactive docs are at `/docs` on the running server.

| Method and path | Purpose |
|---|---|
| `POST /api/auth/signup`, `POST /api/auth/login` | Create an account, get a token |
| `POST /api/auth/mcp-token` | A 30-day token for the user's own AI app |
| `POST /api/eval/token` | A new test user and token. The format is fixed by the brief |
| `GET /api/profile`, `PUT /api/profile` | Read the profile, or replace all of it |
| `GET /api/restaurants`, `GET /api/restaurants/{id}/menu` | Search and menus. Guests can use these too |
| `GET /api/restaurants/choices` | The dishes and cuisines that fit the user |
| `GET /api/cart`, `POST /api/cart/items` | Read and change the cart |
| `DELETE /api/cart/allergens/{allergen}` | Stop avoiding an allergen from the chat. Not an MCP tool, so an AI can't do it |
| `POST /api/orders/preview`, `POST /api/orders` | Preview, then place |
| `GET /api/orders`, `GET /api/orders/{id}`, `POST /api/orders/{id}/cancel` | List, track and cancel |
| `POST /api/chat` | Send a message to Genie. The reply is a stream of events (SSE) |
| `GET /api/conversations`, `GET /api/conversations/{id}` | Chat history |
| `GET /health` | Is the server up, and can it reach the database? |

**Guests** have no token. They can look at food in Hyderabad, and everything else returns 401. A bad or expired token is refused and never treated as a guest, because that person could then be shown food that is unsafe for them.

### Accounts and security

| Topic | Decision |
|---|---|
| Passwords | Hashed with Argon2id (19 MiB, 2 passes) |
| Tokens | JWTs signed with HS256. Login and test tokens last 7 days, MCP tokens 30. The server won't start with a secret under 32 characters |
| One token check | `user_service.get_user_by_token` serves REST and MCP |
| Login errors | A wrong password and an unknown email get the same reply, in about the same time |
| Signup | Built and tested, but closed on the live site to protect our AI credit |
| Test tokens | Public, so the endpoint only creates new users and never opens an existing account |
| Errors | `{"error": {"code", "message"}}`. Input is never repeated, because it could hold a password |
| Database connection | TLS is required |

## 9. Genie, the agent

Genie is a LangGraph graph with six steps. The AI decides only what happens in `think`.

```mermaid
flowchart TD
    Start([User's message]) --> Think

    Think["think<br/>AI: use a tool or reply?"]
    Tools["use_tools<br/>run the MCP tools"]
    CartQ["ask_about_cart<br/>separate order, replace or keep?"]
    Ask["ask_user<br/>code writes the bill"]
    Wait["wait_for_answer<br/>interrupt: saved and paused"]
    Place["place_order<br/>code places the order"]
    Check{"reply_check<br/>numbers and claims true?"}
    Done([Reply to the user])

    Think -->|"tool call, at most 8"| Tools
    Tools -->|"results"| Think
    Tools -->|"dish from another restaurant"| CartQ
    Tools -->|"preview is ready"| Ask
    CartQ --> Done
    Ask --> Wait
    Wait -->|"yes, but over ₹2,000 or budget"| Ask
    Wait -->|"yes to everything"| Place
    Wait -->|"anything else"| Think
    Place -->|"a second order is waiting"| Think
    Place --> Done
    Think -->|"words"| Check
    Check -->|"yes"| Done
    Check -->|"no: rewrite once"| Done

    classDef ai fill:#ffe0bc,stroke:#b35c00,color:#222
    classDef code fill:#c5f0d1,stroke:#1b7a3d,color:#222
    class Think ai
    class Tools,CartQ,Ask,Wait,Place,Check code
```

Orange is the AI. Green is plain code. `reply_check` runs inside the `think` step.

### How it decides to ask or to act

| The user says | Genie does | Decided by |
|---|---|---|
| "I want a dosa": a dish, cuisine, taste, price or time | Searches, adds the best match and says what it assumed | Prompt |
| "Is there anything Chinese?": a question | Names one or two dishes and asks. Adds nothing | Prompt |
| "Something nice": nothing to go on | Asks one short question | Prompt |
| A dish from another restaurant | The app asks: separate order, replace, or keep | Code |
| Any reply to "Shall I place this order?" | A plain yes orders. Everything else goes back to the AI, and the preview is forgotten | Code |

### What counts as a yes

`consent.py` compares words with a short list, in English, Hindi and Telugu. "Yes, order it" passes. "Yes, but make it two" and "yes?" don't. If it's unclear, the answer is no: asking twice is better than ordering by mistake.

### Checking Genie's words

The cart and the bill come from our code, but in a normal reply the AI writes the words. Before the user sees them, `reply_check.py` looks for:

- **Prices and minutes** that aren't in the data the AI was given, or a simple sum of it.
- **"I added it"** or "I cancelled it" when that tool didn't work in this turn.

If something looks wrong, the AI must rewrite the reply once. The second reply is always shown, and logged if it still looks wrong, because a correct sum can look like a mistake. Claims are checked only in English. Numbers are checked in every language.

### Defence against prompt injection

Eight restaurants in the dataset have instructions planted in their description. Genie never sees any description, so this works without knowing which restaurants are affected. Even a tricked AI couldn't order: it has no `place_order` tool, no confirmation id and no way to set an address.

### AI models

- The main model is GPT-6 Luna on OpenRouter. If it fails for any reason, the same conversation goes to Claude Haiku 5.5 on LLM Gateway. A model whose provider has no key is skipped.
- They are separate accounts, so one running out of credit doesn't stop both.
- **Prompt caching:** the tools and fixed instructions come first, then a mark, then the user's details. The provider can reuse everything before the mark.

`POST /api/chat` streams these events: `conversation`, `token`, `tool_start`, `tool_end`, `cart_updated`, `profile_updated`, `cart_question`, `confirmation_required`, `order_placed`, `error`, `done`.

## 10. Memory and preferences

An AI model remembers nothing between calls. Everything Genie "remembers" is saved in Postgres by our code, and sent again when it is needed.

```mermaid
flowchart LR
    subgraph Saved["Saved in Postgres"]
        P["profiles<br/>diet, allergies, budget, city"]
        C["carts<br/>dishes, allergies from the chat"]
        O["orders<br/>past orders"]
        K["checkpoints<br/>this chat's messages,<br/>tool results, waiting preview"]
        M["messages<br/>chat history for the screen"]
    end

    About["describe_user<br/>read again for every message,<br/>and after Genie changes something"]
    Recent["recent_messages<br/>last 10 user messages"]
    AI["AI model"]
    Screen["Your chats<br/>in the web app"]

    P --> About
    C --> About
    O -->|"latest 5"| About
    K --> Recent
    About --> AI
    Recent --> AI
    M --> Screen
```

### What is remembered, and for how long

| Kind of memory | Example | Saved in | Lasts |
|---|---|---|---|
| **This turn** | Tools used so far, at most 8 | Graph state | One message |
| **This conversation** | "Make it two", a preview waiting for a yes | `checkpoint*` tables, by conversation id | Until deleted. It survives a restart |
| **A friend's allergy** | "My friend can't eat peanuts" | Graph state (`avoid`), then `carts.extra_allergens` | This chat, and later carts until the user presses "Stop avoiding" |
| **The user** | "I'm allergic to egg" | `profiles` | Until the user changes it |
| **Past orders** | "The same again, please" | `orders`, `order_items` | Permanent. Genie sees the latest 5 |
| **Chat history** | Opening last week's chat | `conversations`, `messages` | Permanent. For the screen |

**Previous conversations:** a user can reopen an old chat and carry on, because its memory is loaded by the conversation id. A **new** chat doesn't read the words of older chats. It starts with the profile, cart and latest orders.

**Why two copies of a chat?** `messages` has what the user saw. The checkpoint also has the tool results and the paused step, which the AI needs and the user doesn't.

### Preferences

| Preference | Who can change it | How it is applied |
|---|---|---|
| Diet | The user, on the Profile page | **Code** blocks every dish that breaks it |
| Own allergies | The user. Genie can add one with `save_allergy`, never remove one | **Code** blocks |
| Allergies from the chat | Any AI app can add one. Only the user can remove it | **Code** blocks |
| Budget for one order | The user | **Code** asks for an extra yes |
| City and location | The user | **Code** limits the search. Changing the city empties the cart |
| Favourite dishes | Nobody: Genie sees the latest 5 orders | **Prompt** only: it can offer the same again |

- **`save_allergy` isn't on our MCP server.** It changes the profile, so outside apps don't get it.
- **The AI may forget an allergy, but our code doesn't.** After the AI sends one once, it is added to every later search and cart change in that chat (`test_an_allergy_from_an_earlier_search_is_not_forgotten`).
- **Not built:** Genie doesn't work out a user's taste from many orders.

### What the AI is told about the user

| Sent | Never sent |
|---|---|
| Name, gender, city, diet, allergies, budget, cart, latest 5 orders, time | Phone number, saved address, email, token, confirmation id |

## 11. Rate limits and cache

### Rate limits

Every chat message costs AI credit, and anyone can create a test user. So chat has four limits, and a message must pass all of them:

```mermaid
flowchart LR
    Msg([Chat message]) --> A{"User:<br/>10 a minute"}
    A -->|ok| B{"User:<br/>100 a day"}
    B -->|ok| C{"IP address:<br/>300 a day"}
    C -->|ok| D{"All test users:<br/>500 a day"}
    D -->|ok| G([Genie answers])
    A & B & C & D -->|over| R["429 RATE_LIMITED<br/>with Retry-After"]
```

The last one counts only test users, so the demo logins still work if a stranger uses it up.

| What | Limit | Counted by |
|---|---|---|
| `POST /api/chat` | 10 a minute, 100 a day | User |
| | 300 a day | IP address |
| | 500 a day | All test users together |
| `/mcp` | 120 a minute | User |
| Login and signup | 10 a minute | IP address |
| Food pages without a login | 120 a minute | IP address |
| `POST /api/eval/token` | 60 a minute | IP address |

**How it counts:** a fixed window in Redis. The key holds the name, the user or IP address, and the number of the current minute or day. `INCR` counts, and `EXPIRE` deletes old keys. A new minute has a new key, so it starts from zero.

- **Over the limit:** REST returns 429 with `Retry-After`. An MCP tool returns the text `RATE_LIMITED: ...`, so the AI can explain it.
- **If Redis is down,** each server counts in its own memory. Ordering keeps working.
- **Fake addresses:** on Render, we use the `CF-Connecting-IP` header, which Cloudflare writes. A visitor can fake `X-Forwarded-For`, and in our live test that dodged the login limit (`test_a_fake_address_does_not_help`).
- **Why fixed windows?** Two Redis commands and easy to explain. The cost: 10 messages at the end of one minute and 10 at the start of the next are allowed. The daily limit still holds.

### Cache

```mermaid
flowchart LR
    Q([Search or menu]) --> H{"Plain menu<br/>in Redis?"}
    H -->|yes| F["Check diet, allergies and<br/>delivery time for THIS user"]
    H -->|"no, or Redis is down"| D[("Postgres")]
    D -->|"save for 1 hour"| F
    F --> Out([Result])
```

| Data | Cached? |
|---|---|
| Plain restaurants and dishes | Yes, for 1 hour. Loading the dataset again deletes them |
| Finished searches | **Never.** They are filtered for one user, and could show an allergen to another |
| Carts, prices in an order, confirmations, profiles | **Never.** Always read from Postgres |
| Genie's replies | **Never** |

## 12. Monitoring, evals and tests

### Langfuse

Each chat message is one trace. Traces are grouped by user id and by conversation id.

```mermaid
flowchart TD
    T["Trace: chat message<br/>input, reply, error"]
    T --> G1["ask the AI<br/>model, tokens, cached tokens,<br/>cost, time to first word"]
    T --> S1["search_restaurants<br/>inputs, result, time"]
    T --> S2["add_to_cart<br/>refusals are marked as errors"]
    T --> G2["ask the AI"]
    T --> S3["preview_order"]
```

- **What we use it for:** seeing why an answer was poor, and measuring the cost in the evals.
- **Hidden before sending:** the saved name, phone, address and email, confirmation ids, and any email or phone number typed in the chat (`hide_private`). Login tokens are never recorded.
- **Sent on purpose:** diet, allergies, city and the messages, because a wrong answer can't be understood without them.
- **It can't break the chat.** Data is sent in the background. Without keys, or if Langfuse is down, the chat carries on (`test_chat_works_when_langfuse_is_down`).
- **Not recorded:** tool calls from outside AI apps. Those are only in the server log.

The server also logs one line per request and per important event, with user ids and never tokens, emails or passwords.

### Evals

```mermaid
flowchart LR
    I["40 supplied requests<br/>+ 10 of ours"] --> U["New test user<br/>for each"]
    U --> C["Real chat with Genie,<br/>up to a placed order"]
    C --> K["checks.py<br/>plain code: pass or fail"]
    C --> J["judge.py<br/>second AI: honest, helpful, clear"]
    K --> R["Results in the README"]
    J --> R
```

- **Code decides pass or fail.** `checks.py` compares the real cart and order with the dataset files. It doesn't use our own allergy code, because a bug there would hide itself.
- **An AI judges only what code can't,** such as whether a reply is helpful. It is a different model from Genie's, gets the real menu as facts, and must first mark six known examples correctly.
- The supplied requests have only 13 different texts. Our 10 add planted instructions, a closed restaurant, Jain food, several edits in one chat and an unclear yes.

### Tests

425 pytest tests, with a real Postgres and Redis. In the chat tests, only the AI is scripted: MCP, the rules, the memory and the database are real. They also cover simultaneous requests, such as two yes messages at the same moment.

## 13. Deployment and failures

```mermaid
flowchart LR
    B([Browser]) --> V["Vercel<br/>web app"]
    B --> CF["Cloudflare"]
    A([AI apps]) --> CF
    CF --> R["Render<br/>API, MCP server, Genie"]
    R -->|"TLS"| S[("Supabase<br/>Postgres")]
    R --> U[("Upstash<br/>Redis")]
    R --> OR["OpenRouter<br/>main AI model"]
    R -.->|"if it fails"| LG["LLM Gateway<br/>backup AI model"]
    R -.-> L["Langfuse"]
```

Every push to `main` updates the live site. Migrations are run by hand. `backend/Dockerfile` builds the same server for any host that runs Docker, with the exact versions from `uv.lock` and not as root.

| If this fails | Then |
|---|---|
| Main AI model | The backup model gets the same conversation, if its key is set. Otherwise the user sees "Genie can't answer right now". The rest of the app works |
| Redis | Menus come from Postgres, and limits are counted in memory |
| Langfuse | Nothing is recorded. Users notice nothing |
| A tool, in the middle of a chat | Genie gets the error as text and carries on |
| Postgres | A clear 503. Nothing works without it |
| The server restarts | Carts, orders, chats and waiting previews are all in Postgres. Clients reconnect |

**Database connections:** Supabase gives 15 places on its session port. Normal requests use its shared port (6543), where a connection takes a place only during a transaction. Genie's memory needs the session port and uses at most 2.

<details>
<summary>Settings (environment variables)</summary>

[`backend/.env.example`](backend/.env.example) explains each one.

| Variable | Purpose |
|---|---|
| `DATABASE_URL`, `REDIS_URL` | Postgres and Redis |
| `JWT_SECRET`, `ACCESS_TOKEN_DAYS`, `MCP_TOKEN_DAYS` | Login tokens |
| `SIGNUP_OPEN` | `false` closes signup |
| `LLM_MODEL`, `LLM_FALLBACK_MODEL`, `OPENROUTER_API_KEY`, `LLM_GATEWAY_API_KEY` | AI models |
| `LLM_TEMPERATURE`, `LLM_MAX_TOKENS`, `LLM_TIMEOUT_SECONDS` | How the models answer |
| `CHAT_PER_MINUTE`, `CHAT_PER_DAY`, `CHAT_PER_DAY_PER_IP`, `CHAT_PER_DAY_TEST_USERS`, `GUEST_PER_MINUTE`, `LOGIN_PER_MINUTE`, `MCP_PER_MINUTE`, `EVAL_TOKENS_PER_MINUTE` | Rate limits |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_BASE_URL` | Monitoring |
| `FRONTEND_ORIGIN` | The web app's address, for CORS |
| `TRAVEL_SPEED_KMPH`, `ROAD_FACTOR`, `CONFIRMATION_TTL_MINUTES`, `SIM_SPEED` | Delivery and orders |
| `VITE_API_URL`, `VITE_SIGNUP_OPEN`, `VITE_SKIP_LOGIN` | Web app only. These are public |

</details>

## 14. Decisions and trade-offs

| Decision | Why | Cost |
|---|---|---|
| Rules in code, not in the prompt | A prompt can be ignored or tricked | More code to write and test |
| Code reads the yes, not the AI | Nobody can talk the AI into ordering | A long, friendly "yes" is asked again |
| Genie uses our own MCP server | The same path and checks as outside apps | A little extra work per tool call |
| One server for REST, MCP and Genie | Simple to run and explain | Parts can't scale separately |
| Postgres for the agent's memory, not Redis | Chats and waiting orders survive a restart | Slightly slower |
| Replies are checked before they are shown | No half answers and fewer wrong prices | The first word appears later |
| Search filters in Python, not SQL | One plain loop holds every rule | Many more dishes would need a search engine |
| Order status worked out from the time | No worker, and correct after a restart | Not a real kitchen feed |
| Straight-line distance × 1.3 | Free, fast and predictable | Ignores traffic |
| Descriptions are never returned | Removes the known injection route | Loses the marketing text |

**Where the brief left it open**

| Question | Our answer |
|---|---|
| Enforce `open_hours` as well as `is_open`? | No, only a warning. The brief names `is_open`, and strict hours would block orders at night |
| Add dishes from another city? | They can be added by id, but not ordered. Food can't travel between cities |
| Does the budget cover the whole order? | Yes |
| Delivery fees or taxes? | None in the dataset, so the total is the sum of the dishes |
| Order without a saved address? | Yes. Test users have none, so the preview says where the order goes |

## 15. Known limits

- **Consent in outside apps.** We can prove that an order was previewed, but not that a person, rather than their AI, said yes.
- **"Keep my cart".** After Genie asks about replacing the cart, our code allows the replacement for that one dish in the next message. Understanding the answer is up to the AI.
- **`PUT /api/profile` replaces the whole profile.** The web app gets the newest profile first and changes only what the user changed, so an old form can't delete a newer allergy. Two saves at the same moment can still overwrite each other.
- **Numbers in restaurant names.** Genie can read the 85 in "Sweet Corner 85" as a price limit.
- **Only 7 allergens are listed** in the dataset. Fish isn't one of them, so Genie says that it can't check.
- **Tokens can't be cancelled early,** except by changing `JWT_SECRET`, which logs everyone out.
- **No password reset or email check.** Login attempts are limited per IP address, not per account.
- **Old chats and test users are never deleted automatically.**

## 16. How it was built

Each step had a check to pass before the next one started. The commit history follows the same order.

| Step | Check |
|---|---|
| 1. Project setup | Both apps start |
| 2. Database | 120 restaurants and 3,000 dishes, even after loading twice |
| 3. Accounts | The example request in the brief returns a working token |
| 4. Search and delivery time | D2114 takes 19 minutes from the centre of Bengaluru |
| 5. Cart and orders | Every rule in section 2 has a test |
| 6. MCP server | A full order works from MCP Inspector |
| 7. First deployment | A full order works on the live `/mcp` |
| 8. Agent | Nothing is ordered before a yes |
| 9. Web app | Signup to a delivered order works in a private window |
| 10. Rate limits and Langfuse | The 11th message in a minute is refused, and traces hold no personal data |
| 11. Evals | At least 25 requests, with no rule broken |
