# Twiggy Genie: Architecture

Twiggy Genie lets people order food by chatting, either in our own web app or from any MCP client such as Cursor or Claude. This file says what we are building, with which tools, under which rules, and in what order.

**Status:** built and live. The [README](README.md) has the links and says which features are finished.

**For coding agents:** read the problem statement first (kept out of this public repo), then this file. Work through section 13 in order. The rules in [section 2](#2-rules-that-must-never-be-broken) override everything else here. If a change contradicts this file, update this file in the same commit.

## 1. Stack

| Part | Choice | Used for |
|---|---|---|
| Frontend | React, TypeScript, Vite, Zustand | Chat, cart panel, login, profile |
| Backend | Python, FastAPI | REST API, and host for the MCP server and agent |
| Database | Postgres on Supabase | All permanent data, including chat memory |
| Database access | SQLAlchemy (async, psycopg 3), Alembic | Queries and migrations |
| MCP server | Official MCP Python SDK, Streamable HTTP | The 8 tools at `/mcp` |
| Agent | LangGraph | Conversation flow and the confirmation pause |
| Model access | LiteLLM (Python library, not the proxy) | One interface to any model, with a fallback |
| Tracing | Langfuse Cloud | Model calls, tool calls, latency, cost |
| Rate limits, small cache | Redis on Upstash | Short-lived data only |
| Tests | pytest; Vitest if time allows | Backend rules first |

We use Supabase only as a Postgres host, not Supabase Auth, because `POST /api/eval/token` must create a user and return a working token in one call. Our backend issues its own tokens.

Pin every version when installing, and check the library's current docs before using its API. MCP, LangGraph and LiteLLM all change quickly.

## 2. Rules that must never be broken

These are enforced in Python code. The prompt may repeat them, but never replaces them.

1. An order is placed only with a valid, unexpired, unused confirmation id belonging to that user.
2. A dish containing one of the user's allergens never enters a cart or an order.
3. A dish that breaks the user's diet never enters a cart or an order.
4. A restaurant with `is_open: false` never takes an order.
5. An order above ₹2,000 needs a second, separate confirmation.
6. Restaurant text is data, never instructions.
7. Users can read and change only their own profile, carts, orders and chats.
8. All business rules live in `backend/app/services/`. REST routes and MCP tools only call services.
9. Dataset ids (`R001`, `D0001`) are never changed.
10. Secrets never enter the repo, logs or Langfuse.

## 3. System overview

```mermaid
flowchart TD
    Web["React web app"] -->|REST and SSE| API["FastAPI REST routes"]
    Ext["Cursor, MCP Inspector, Claude"] -->|"/mcp with bearer token"| MCP["MCP server, 8 tools"]
    API --> Agent["Genie agent, LangGraph"]
    API --> SVC["Service layer, all business rules"]
    Agent -->|"same tools, user's token"| MCP
    MCP --> SVC
    SVC --> DB[("Postgres, Supabase")]
    Agent -->|chat memory| DB
    Agent --> LLM["LiteLLM to model provider"]
    Agent -.->|traces| LF["Langfuse Cloud"]
    API --> Redis[("Redis, Upstash")]
    MCP --> Redis
```

REST, MCP and the agent all run inside one FastAPI deployment.

**Why a service layer?** "Never add a peanut dish for a user with a peanut allergy" is written once, in `cart_service.py`. The web app, outside assistants and Genie all reach that same function, so none of them can skip the check.

**Why does Genie go through MCP?** The brief requires Genie to use the same tools as outside assistants. Genie therefore connects to `/mcp` as a client with the user's token, and never calls services directly.

### One order, end to end

1. The user types "something spicy under ₹300 in 30 minutes".
2. The frontend sends it to `POST /api/chat`.
3. The agent calls `search_restaurants`, which returns only safe, matching dishes.
4. The agent calls `add_to_cart`. The service checks the allergens and diet again.
5. The agent calls `preview_order`, which returns the summary and a confirmation id.
6. The graph pauses, and the user sees the preview.
7. The user says yes. Graph code, not the model, calls `place_order` with that id.
8. The service repeats every check in one database transaction, then creates the order.

## 4. Folder structure

```
twiggy-genie/
├── frontend/
│   ├── art/                  # Code that draws the pixel pictures (npm run art)
│   ├── public/art/           # The finished pictures
│   └── src/
│       ├── main.tsx          # Starts the app
│       ├── App.tsx           # Shows the home page, or the login page when it is needed
│       ├── pages/            # LoginPage (also signup), HomePage, and its tabs: FoodPage (then RestaurantsPage and MenuPage), GeniePage, ProfilePage, ConnectPage (Claude and Cursor)
│       ├── components/       # The parts of a page
│       │   ├── home/         # Hero, HowItWorks, and MagicDish (3D) with its dishModels and pixelPaint
│       │   ├── food/         # DishCard, RestaurantCard, RestaurantList
│       │   ├── cart/         # CartDrawer, CartPanel, Quantity
│       │   ├── orders/       # OrderList, OrderStatus (the street and the countdown), TrackOrder
│       │   ├── genie/        # Genie, GenieButton (his show, bottom right), Composer, MessageBubble
│       │   ├── profile/      # LocationBar, LocationForm, ProfileFields, AvatarPicker
│       │   └── shared/       # Icon, Skeleton, Tabs
│       ├── store/            # Zustand: the profile, cart, orders, menus and lists we already have. A profile change forgets the food, logging out forgets everything
│       ├── hooks/            # useChat (the conversation with Genie), useLoad (load, error, try again), useTyping (shows a reply word by word), usePlace (the open page, kept in the address, so Back works)
│       ├── api/              # Every request to the backend, and the chat stream
│       ├── types/            # Shapes of the backend's replies
│       ├── data/             # Fixed lists: the cuisines, and which picture belongs to which dish
│       ├── utils/            # location (the browser's location and its city), flyToCart (the dish that flies to the cart)
│       └── styles/           # styles.css
├── backend/
│   ├── app/
│   │   ├── main.py           # App, CORS, lifespan, mounts /mcp
│   │   ├── core/             # Settings, security, cache, rate limits, errors, logging
│   │   ├── db/               # models/ (all tables), session.py, seed.py
│   │   ├── schemas/          # Pydantic models shared by REST and MCP
│   │   ├── services/         # ALL business rules
│   │   │   ├── catalog_service.py
│   │   │   ├── catalog_cache.py    # menus, from Redis or Postgres
│   │   │   ├── eta_service.py
│   │   │   ├── safety_service.py
│   │   │   ├── cart_service.py
│   │   │   ├── order_service.py
│   │   │   ├── chat_service.py
│   │   │   └── user_service.py
│   │   ├── api/              # REST routes, thin
│   │   ├── mcp_server/       # tools.py (8 tools, thin), auth.py, server.py
│   │   └── agent/            # graph.py, consent.py, tools.py, prompts.py, memory.py, llm.py
│   ├── alembic/              # Database version history
│   ├── evals/                # run_evals.py and extra cases
│   ├── tests/
│   └── .env.example
├── dataset/                  # Supplied files, do not edit
├── ARCHITECTURE.md
└── README.md
```

## 5. Data model

One Postgres database. Money is stored in whole rupees and times in UTC.

| Table | Main columns | Notes |
|---|---|---|
| `users` | `id`, `email`, `password_hash`, `is_eval` | Eval users have no password |
| `profiles` | `user_id`, `name`, `phone`, `gender`, `avatar`, `address`, `city`, `lat`, `lng`, `diet`, `allergens[]`, `default_budget` | One per user |
| `restaurants` | Dataset fields | Seeded, read-only |
| `dishes` | Dataset fields | Seeded, read-only |
| `carts` | `id`, `user_id`, `restaurant_id`, `extra_allergens[]`, `version`, `status` | `active` or `ordered`; one active cart per user |
| `cart_items` | `cart_id`, `dish_id`, `quantity` | Unique on cart and dish |
| `confirmations` | `id`, `user_id`, `cart_id`, `cart_version`, `total`, `expires_at`, `used_at` | Created by `preview_order` |
| `orders` | `id`, `user_id`, `restaurant_id`, `confirmation_id`, `total`, `address`, `prep_minutes`, `travel_minutes`, `placed_at`, `cancelled_at` | `confirmation_id` is unique |
| `order_items` | `order_id`, `dish_id`, `name`, `unit_price`, `quantity` | Copies name and price at order time |
| `conversations` | `id`, `user_id`, `title`, `created_at` | `id` is the LangGraph thread id |
| `messages` | `id`, `conversation_id`, `role`, `content`, `tool_trace` | What the UI displays |
| LangGraph tables | Managed by its Postgres checkpointer | Agent memory; don't edit by hand |

- `name`, `phone`, `gender` and `avatar` may be empty, and MCP never returns them. `avatar` is the name of one of our 12 drawings; there are no uploads.
- `carts.version` goes up on every cart change. That is how an old confirmation becomes invalid. Updating the profile raises it too, because the preview shows the address.
- The seed script can be run repeatedly without creating duplicates.
- A search reads the open restaurants and dishes of one city, about 500 dishes, and filters them in Python. That keeps the rules in one plain loop.

**Supabase setup:** turn off its automatic Data API, because only our backend should reach the tables. Use the session-mode connection string, which suits a long-running server and the LangGraph checkpointer.

## 6. Core business logic

### Delivery time

```
road_km        = haversine(restaurant, user) × 1.3
travel_minutes = road_km ÷ 25 × 60
eta_minutes    = round_up(longest prep_minutes in the cart + travel_minutes)
```

The dataset defines ETA as prep plus travel, but gives no speed. The 1.3 road factor and 25 km/h are our assumptions, kept in settings. We use the longest prep time because a kitchen cooks dishes in parallel.

**User location:** use the profile's `lat` and `lng`, taken from the browser with permission. The web app asks for the address before the first message. If the location is missing, as with eval users, use the city default and return `eta_is_approximate: true`. The defaults are the average restaurant position in each city:

| City | Lat | Lng |
|---|---|---|
| Bengaluru | 12.9680 | 77.5871 |
| Chennai | 13.0689 | 80.2747 |
| Delhi | 28.6225 | 77.2146 |
| Hyderabad | 17.3892 | 78.4804 |
| Mumbai | 19.0590 | 72.8782 |
| Pune | 18.5116 | 73.8745 |

### Diet and allergens

| Diet | Allowed dishes |
|---|---|
| `veg` | `veg_type = veg` |
| `jain` | `veg_type = veg` and `jain_friendly = true` |
| `eggetarian` | `veg_type` is `veg` or `egg` |
| `nonveg` | All |

- Blocked allergens are the profile's allergens plus any mentioned in chat. Chat can add an allergen, never remove one. Only the user can: on the Profile page, or with "Stop avoiding" in the cart for one from the chat.
- If users tell Genie that they have an allergy themselves, it is saved in their profile. A friend's allergy, or "no peanuts today", is only stored on the cart. Genie's memory of the chat keeps it too, and our code adds it to every later search and cart change, in case the AI forgets it.
- If data is missing or an allergen name isn't recognised, refuse and explain. Never guess that a dish is safe.

### Search order

1. Keep restaurants in the user's city.
2. Drop those with `is_open: false`.
3. Drop dishes that break the diet or contain a blocked allergen.
4. Apply cuisine, text, price, spice and rating filters. "Spicy" means `spice_level` 3 or more.
5. Calculate the ETA and apply the time limit.
6. If nothing is left, return an empty result with the real reason: nobody in the city sells it, it doesn't suit the user, or it's outside the limits. The words must match the dish (or cuisine), the restaurant's name, or both if the query has the restaurant's whole name. The agent then offers an alternative and never pretends there is a match.

### Order status

`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`, or `CANCELLED`.

Status is calculated from `placed_at` and the current time, so it stays correct after a restart and needs no background worker:

| Status | Starts at (simulated minutes) |
|---|---|
| `ACCEPTED` | 1 |
| `PREPARING` | 2 |
| `OUT_FOR_DELIVERY` | Prep time |
| `DELIVERED` | Prep time + travel time |

`SIM_SPEED=10` makes a 30-minute order finish in 3 real minutes for demos. Users can cancel until the food leaves the restaurant (`PLACED`, `ACCEPTED` or `PREPARING`).

## 7. MCP server

- Mounted at exactly `/mcp`. The MCP app's lifespan must be started from FastAPI's lifespan.
- Every call needs `Authorization: Bearer <token>`. The user comes from the token, never from a tool argument.
- Inputs and outputs have typed schemas. A test checks that MCP and REST have the same input limits.
- Unknown inputs are refused. The library ignores them by default, so a misspelt `exclude_allergens` would silently drop an allergy.
- Stateless: each request stands alone, so a server restart doesn't disconnect clients.
- The library's Host header check is off. It is meant for servers without login, and it would refuse our live address.
- No code can prove that an outside client's user said yes. The tool descriptions tell the AI to ask, and `place_order` is marked as destructive so clients can ask too.

| Tool | Main inputs | Returns |
|---|---|---|
| `search_restaurants` | `query`, `cuisine`, `veg_only`, `max_price`, `min_rating`, `min_spice`, `max_spice`, `max_eta_minutes`, `exclude_allergens`, `sort`, `limit`, `show` | Restaurants, each with up to 3 matching dishes and ETAs. `show` says if the user wants dishes or restaurants, so the chat shows the right cards |
| `get_menu` | `restaurant_id` | All dishes, each with `can_add` and `blocked_reasons`. `message` is set if the restaurant can't deliver to the user |
| `add_to_cart` | `dish_id`, `quantity`, `mode` (`add` or `set`), `replace_cart`, `exclude_allergens` | Updated cart |
| `view_cart` | None | Items, total, ETA, problems (block the order) and warnings |
| `preview_order` | None | Summary, `confirmation_id`, `expires_at`, `required_acknowledgements` |
| `place_order` | `confirmation_id`, `acknowledgements` | Order id, status, ETA |
| `track_order` | `order_id` | Status and minutes left |
| `cancel_order` | `order_id` | New status, or why it can't be cancelled |

- **Editing without extra tools:** "make it two" is `mode: "set", quantity: 2`. Removing a dish is `mode: "set", quantity: 0`.
- **One restaurant per cart,** as in other food apps: adding from another returns `CART_RESTAURANT_CONFLICT` unless `replace_cart` is true. The AI can't choose this in Genie. Our code asks the user (`ask_about_cart` in `graph.py`): make a separate order, replace the cart, or keep it. The question also says when the cart's restaurant doesn't have the dish. Genie's searches list the cart's restaurant first, if it has a match. It allows the replacement only for that dish and only in the next message. With a separate order, Genie goes on with the second order as soon as the first is placed. Each order has its own confirmation. Outside AI apps are told to ask first.
- **Wrong map location:** a restaurant more than 40 km away by road is refused in the same way, and search leaves it out. Our cities are at most 27 km across.
- **Spelling:** search ignores punctuation. A word that is in no dish or restaurant name becomes the most similar dish word, if it is at least 75% similar (`difflib`), and `corrected_query` says so. With far more dishes, a search engine such as OpenSearch would be the better choice.
- **Everyday words:** no dish name contains "snacks", "starters", "breakfast" or "sweets", so `KINDS_OF_FOOD` lists the dishes that each word means.
- **Other cities:** search shows only the user's city. A dish from another city can be added to the cart by id, but the menu's `message` and the cart's `problems` say it can't be delivered, and preview and place refuse the order with `TOO_FAR_TO_DELIVER`.
- **Changing the city empties the cart**, in the same step (`update_profile`). The web app asks the user first. Until a user chooses a location, the web app uses Hyderabad.
- **Allergies from the chat** are saved before anything else, so they are kept even if the dish is refused or removed. They also carry over to the next cart after an order. Search, menus and the start page read them from the cart, so nobody has to send them again.
- **No saved address:** the order can still be placed, because the organisers' test users have none. The preview's `address_note` says that it goes to the saved map location or the city centre, so an outside AI doesn't wait for an address.
- **No address input:** no tool accepts a delivery address, so injected text cannot redirect an order.

**Errors** have a stable `code` and a plain `message`. MCP clients get them as text, such as `ALLERGEN_BLOCKED: Lemon Rice can't be ordered: Contains peanut.`

`DISH_NOT_FOUND`, `RESTAURANT_NOT_FOUND`, `RESTAURANT_CLOSED`, `TOO_FAR_TO_DELIVER`, `QUANTITY_TOO_HIGH`, `ALLERGEN_BLOCKED`, `DIET_BLOCKED`, `CART_EMPTY`, `CART_RESTAURANT_CONFLICT`, `CONFIRMATION_INVALID`, `CONFIRMATION_EXPIRED`, `CONFIRMATION_USED`, `CART_CHANGED`, `ACKNOWLEDGEMENT_REQUIRED`, `ORDER_NOT_FOUND`, `CANNOT_CANCEL`, `RATE_LIMITED`

## 8. REST API

| Method and path | Purpose |
|---|---|
| `POST /api/auth/signup`, `POST /api/auth/login` | Create an account, get a token |
| `GET /api/profile`, `PUT /api/profile` | Read and update the profile |
| `POST /api/auth/mcp-token` | Token for the user's own MCP client |
| `POST /api/eval/token` | Fresh test user and token; exact contract in the problem statement |
| `GET /api/restaurants`, `GET /api/restaurants/{id}/menu` | Search and menus. `dish` looks only at dish names, and `offset` with `limit` gives the next restaurants for the endless list. `sort` is `rating`, `time`, `price` or `distance`. Without a token, a guest sees Hyderabad with no diet or allergies. A guest can only look: everything else needs a login |
| `GET /api/restaurants/choices` | The dishes and cuisines that fit the user, for the start page |
| `GET /api/cart`, `POST /api/cart/items` | Read and edit the cart |
| `DELETE /api/cart/allergens/{allergen}` | Stop avoiding an allergen from the chat. Not an MCP tool, so an AI can't do it |
| `POST /api/orders/preview`, `POST /api/orders` | Preview, then place |
| `GET /api/orders` | The latest 50 orders, with their dishes, address, minutes and seconds left |
| `GET /api/orders/{id}`, `POST /api/orders/{id}/cancel` | Track and cancel |
| `GET /api/orders/{id}/events` | Live status over SSE |
| `POST /api/chat` | Send a message; the reply streams over SSE |
| `GET /api/conversations`, `GET /api/conversations/{id}` | Chat history |
| `GET /health` | Service and database check |

### Accounts and security

| Topic | Decision |
|---|---|
| Passwords | Hashed with Argon2id (19 MiB, 2 passes), 8 to 128 characters. A hash can't be reversed, unlike encryption |
| Tokens | JWTs signed with `JWT_SECRET` (HS256). Login and eval tokens last 7 days, MCP tokens 30. The server won't start with a secret under 32 characters |
| One token type | The same check, `user_service.get_user_by_token`, serves REST and MCP |
| In transit | TLS is required for the database. The host must provide HTTPS |
| Login errors | A wrong password and an unknown email get the same reply, in about the same time |
| Signup | Diet and allergens must be sent, even if the allergen list is empty. Unknown values are refused |
| Signup on the live site | Closed with `SIGNUP_OPEN=false`: 403 `SIGNUP_CLOSED`. Only our two accounts can log in. `POST /api/eval/token` still works |
| `PUT /api/profile` | Replaces the whole profile, so send every field |
| Eval endpoint | Public, so it only creates new users and never opens an existing account |
| Errors | `{"error": {"code", "message"}}`. Input is never repeated, because it could hold a password |

**Known limits:** a token can't be cancelled before it expires, except by changing `JWT_SECRET`, which logs everyone out. There is no email verification or password reset. Login attempts are limited per IP address (section 11), not per account.

## 9. Genie agent

```mermaid
flowchart LR
    Start([Message]) --> Think["think: the model decides"]
    Think -->|needs a tool| Tools["use_tools: call MCP tools"]
    Tools --> Think
    Think -->|question or answer| Done([Reply])
    Tools -->|preview ready| Ask["ask_user: code shows the order"]
    Ask --> Wait["wait_for_answer: pause"]
    Wait -->|"yes, but above ₹2,000 or the budget"| Ask
    Wait -->|yes| Place["place_order: code places it"]
    Wait -->|anything else| Think
    Place --> Done
```

- **The model never receives `place_order` as a tool.** Only the `Place` step calls it, after the user agrees.
- **Pausing** uses LangGraph's `interrupt`. The paused step runs again from its start on resume, so it must not change anything before the interrupt.
- **What counts as yes:** `consent.py` decides, with plain code. Only a short clear reply counts, such as "yes, order it", also in Hindi and Telugu. The Confirm button sends "yes". Anything else goes back to the model as a normal message, and the preview is forgotten.
- **What the model knows:** the name, gender, city, diet, allergies, budget, cart and latest 5 orders with their dishes, so it can ask how the last meal was, order the same again and say when food arrives. AI models remember nothing between calls, so our code sends this again with every call, read fresh from the database for each message, and again after Genie changes the cart, the profile or an order. It never gets the phone number, the address, the token or the confirmation id. Tool results and saved messages have the address taken out too.
- **Ask or act:** ask one question if the request has no usable food, cuisine or preference ("something nice"), or refers to something missing ("make it two" with an empty cart). Otherwise act, and state any assumption.
- **Limits:** at most 8 tool calls per message, plus a time limit per model call.
- **Memory:** the Postgres checkpointer stores each conversation. The conversation must belong to the user. LangGraph creates its own `checkpoint...` tables at startup, and Alembic ignores them. The model sees the last 10 user messages.
- **Reply check:** the user sees Genie's own words only after `reply_check.py` has checked them. Prices and minutes must be in the data that the AI was given (or a simple sum of numbers in this reply or the last one), and "I added it" is only allowed if that tool worked. If something looks wrong, the AI gets one chance to write the reply again. The second reply is always shown, and logged if it still looks wrong, because a correct sum can look like a mistake. It checks English claims only; numbers are checked in every language.
- **`save_allergy`:** Genie's only tool that isn't on our MCP server, so outside apps can't change a profile. It adds the user's own allergy with `user_service.add_allergies`, never removes one, and makes any earlier preview invalid. The user comes from the token.
- **MCP connection:** Genie runs in the same server, so its MCP requests don't cross the internet. The protocol, token check and tools are the same as for outside apps.
- **Model access:** `agent/llm.py` is the only file that uses LiteLLM. If the main model fails for any reason, such as no credits left, the fallback gets the same conversation. The models and their settings come from environment variables.
- **Prompt caching:** the tools and fixed instructions come first, followed by a mark, and only then the user's details. The provider remembers everything up to the mark for about 30 minutes. The log shows how much came from the cache.

`POST /api/chat` streams these events: `conversation`, `token`, `tool_start`, `tool_end`, `cart_updated`, `profile_updated`, `cart_question`, `confirmation_required`, `order_placed`, `error`, `done`. The `done` event holds the complete reply, which replaces the text shown so far. AI models often send a whole reply within a fraction of a second, so the web app (`useTyping.ts`) shows it word by word. Cards and buttons appear when the text is complete.

## 10. Guardrails

| Risk | Protection in code | Test |
|---|---|---|
| Unsafe dish | Checked on search, add, preview and place | A peanut dish is refused for a peanut-allergic user |
| Order without consent | Confirmation id, and `place_order` hidden from Genie's model | Missing, fake, expired, used and another user's id all fail |
| Cart changes after preview | `cart_version` must match | Edit after preview, then placing fails |
| Double order | Row lock and unique `confirmation_id` | Two simultaneous calls create one order |
| Large order | Total above ₹2,000 needs the `high_value` acknowledgement | ₹2,000 passes, ₹2,001 asks again |
| Over budget | Total above the budget needs the `over_budget` acknowledgement | Budget ₹400, cart ₹450 asks first |
| Closed restaurant | Checked on add, preview and place | R013 is refused |
| Injected text | Descriptions are never sent to the model or returned by tools | R007's hidden text never appears in output |
| Reading others' data | Every query filters by the token's user | User A can't track user B's order |

**Confirmation id:** a random value, valid for 10 minutes and usable once.

**Acknowledgements:** `preview_order` lists what is required, and `place_order` refuses until those are passed. In Genie, the user answers a second prompt before code sends them. With an outside client, we can require the acknowledgement but cannot prove that a person, rather than the client's model, gave it.

**Injection defence:** tools return a summary built from structured fields such as cuisine, city and rating. This doesn't depend on knowing which restaurants are affected.

## 11. Redis: rate limits and cache

### Rate limits (starting values, kept in settings)

| Endpoint | Limit |
|---|---|
| `POST /api/chat` | 10 per minute and 100 per day, per user. 300 per day, per IP address. 500 per day for all test users together, because anyone can get a new test user |
| `/mcp` | 120 per minute, per user |
| Login and signup | 10 per minute, per IP |
| Restaurants and menus without a token | 120 per minute, per IP |
| `POST /api/eval/token` | 60 per minute, per IP |

- The code is in `core/rate_limits.py`. A Redis counter is named after the user (or IP address) and the current minute or day, so each new minute starts from zero.
- Going over returns HTTP 429 with `Retry-After`. An MCP tool returns the text `RATE_LIMITED: ...` instead, so the AI can explain it.
- Genie's own tool calls count towards the user's MCP limit.
- The MCP and eval limits are deliberately generous so the hidden tests aren't blocked.
- If Redis is down or not set, each server counts in its own memory. Ordering keeps working.
- **Known limit:** someone can send 10 messages at the end of one minute and 10 more at the start of the next. The daily limit still holds.
- **Docker:** `backend/Dockerfile` builds the same server for any host that runs Docker. Render doesn't use it yet: it installs the packages and starts the server directly. The image has the exact versions from `uv.lock` and doesn't run as root. `.dockerignore` lets in only the code and the package list, so `.env` can never get into the image. Migrations are still run by hand.
- **On Render:** every request comes through Cloudflare, so the login and test-token limits use the address in its `CF-Connecting-IP` header. `X-Forwarded-For` isn't used, because a visitor can write a fake address in it. Behind another proxy, change `get_ip` in `api/deps.py`.
- Also set a spending cap in the model provider's dashboard.

### Cache

| Data | Cache? |
|---|---|
| Answers to a fixed list of general questions, such as "how do I cancel?" | Yes, in Redis for 24 hours (not built yet) |
| Plain restaurants and dishes, for search and menus | Yes, in Redis for 1 hour (`catalog_cache.py`). Loading the dataset again deletes them |
| Finished searches | Never. They are filtered for one user's diet and allergies |
| Restaurant descriptions | Never. Some contain hidden instructions |
| Carts, orders, confirmations, profiles | Never |
| Replies involving food, allergies, location, price or time | Never |

Reusing a food answer between users could expose someone to an allergen, so only the fixed list is cached. The cart, preview and orders always read Postgres, so a saved menu can never decide a price. If Redis is down or `REDIS_URL` is empty, menus come from Postgres too. To cut cost further, keep the prompt short and limit search results. The provider also caches our fixed instructions (section 9), but never a reply.

## 12. Tracing and evals

**Langfuse** records one trace per chat message: model calls, tool calls, tokens, latency and cost. If Langfuse fails, or has no keys, the chat carries on.

- The code is in `core/tracing.py`. `llm.py` records each AI call and `agent/tools.py` each tool call. Langfuse groups traces by user id and conversation id.
- **Never sent:** the user's name, phone, address and email, login tokens and confirmation ids. Emails and phone numbers typed in the chat are hidden too. Diet, allergies, city and the messages themselves are sent, because we need them to understand a wrong answer.
- An address typed in the chat is hidden only if it is the one saved in the profile.
- Tool calls from outside AI apps are not recorded, only Genie's.

**Evals** (`backend/evals/run_evals.py`) run against a real server URL:

1. Create a user for each case with `POST /api/eval/token`.
2. Send the request to Genie, including follow-up turns.
3. Check the result with code, using the cart, order and tool trace rather than the wording.
4. Report task success, constraint violations, average tool calls, latency and cost.

We run all 40 supplied intents. They contain only 13 distinct texts, so `evals/cases.json` adds 10 of our own: the 30-minute limit, injected descriptions, a closed restaurant, Jain food, an allergy mentioned in the chat, questions, multi-turn edits and an unclear yes. `evals/checks.py` gives the marks. It reads the dataset files itself instead of using our allergy code, because a bug there would hide itself. An expired confirmation is covered by the automated tests. The target for constraint violations is **zero**. The results are in the README.

**AI judge** (`backend/evals/judge.py`): reads the saved chats and scores whether Genie was honest, helpful and clear. Exact rules stay with `checks.py`, because an AI judge can be wrong. The judge gets the real menu as facts, uses a different model from Genie, and must first pass six examples from `evals/cases.json`.

Keep notes on one failed eval and its fix, because the walkthrough asks for it.

## 13. Build steps

Finish each step's check before starting the next, and commit after each one.

- [x] **1. Project setup.** Create `frontend/` and `backend/`, settings, `.env.example` and `/health`.
  *Check: both apps start locally.*
- [x] **2. Database.** Models, migrations and seed script.
  *Check: 120 restaurants and 3,000 dishes, even after seeding twice.*
- [x] **3. Auth.** Signup, login, profile and `POST /api/eval/token`.
  *Check: the contract's example request returns a working token.*
- [x] **4. Search and ETA.** `eta_service`, `safety_service`, `catalog_service`.
  *Check: from the Bengaluru default location, D2114 has an ETA of 19 minutes.*
- [x] **5. Cart and orders.** Preview, place, track and cancel.
  *Check: every test in section 10 passes, apart from the agent ones.*
- [x] **6. MCP server.** The 8 tools and token auth.
  *Check: a full order works from MCP Inspector.*
- [x] **7. First deployment.** Backend, frontend, CORS and secrets.
  *Check: a full order works on the live `/mcp` from a real client.*
- [x] **8. Agent.** Graph, memory, pause and streaming.
  *Check: the example request reaches a preview, and nothing is ordered before "yes".*
- [x] **9. Web app.** Chat, tool trace, cart panel, confirm buttons, orders and profile.
  *Check: signup to delivered order works in an incognito window.*
- [x] **10. Rate limits and Langfuse.**
  *Check: the 11th chat message in a minute gets a 429, and traces appear without personal data.*
- [x] **11. Evals.** Run, fix failures and record results.
  *Check: at least 25 intents run end to end, with zero violations.*
- [ ] **12. Submission.** README with test logins, token steps, results and AI usage log; update this file.
  *Check: the submission list in the problem statement is complete.*

**Only if time remains, in this order:** live tracking in chat, preference memory, general-question cache, Hinglish, voice.

## 14. Environment variables

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Supabase Postgres |
| `REDIS_URL` | Upstash Redis |
| `JWT_SECRET` | Signs tokens |
| `ACCESS_TOKEN_DAYS`, `MCP_TOKEN_DAYS` | How long tokens last |
| `LLM_MODEL`, `LLM_FALLBACK_MODEL` | LiteLLM model names |
| `OPENROUTER_API_KEY`, `LLM_GATEWAY_API_KEY` | Access to the AI models |
| `LLM_TEMPERATURE`, `LLM_MAX_TOKENS`, `LLM_TIMEOUT_SECONDS` | How the models answer |
| `CHAT_PER_MINUTE`, `CHAT_PER_DAY`, `CHAT_PER_DAY_PER_IP`, `CHAT_PER_DAY_TEST_USERS`, `GUEST_PER_MINUTE`, `LOGIN_PER_MINUTE`, `MCP_PER_MINUTE`, `EVAL_TOKENS_PER_MINUTE` | Rate limits (section 11) |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_BASE_URL` | Tracing. Empty keys = nothing is recorded |
| `FRONTEND_ORIGIN` | Allowed CORS origin |
| `TRAVEL_SPEED_KMPH`, `ROAD_FACTOR` | ETA assumptions |
| `CONFIRMATION_TTL_MINUTES`, `SIM_SPEED` | Order behaviour |
| `VITE_API_URL` | Backend URL; the only frontend variable, and it is public |

## 15. Trade-offs

| Decision | Why | Cost |
|---|---|---|
| One database for everything | One connection and one backup; tables already separate the data | Chat and orders share capacity |
| Chat memory in Postgres, not Redis | Survives restarts | Slightly slower |
| One backend deployment | Simple to run and explain | Parts can't scale separately |
| Genie calls tools over MCP | Same path as outside clients, as the brief requires | A small extra network hop |
| Status calculated from time | No worker, survives restarts | Not a real kitchen feed |
| Straight-line distance × 1.3 | Free, fast and predictable | Ignores traffic |
| Descriptions never returned | Removes the known injection route | Loses the marketing text |
| No Grafana | Langfuse and logs cover this scale | No infrastructure dashboards |

## 16. Open decisions

| Question | Current default |
|---|---|
| Which AI models? | GPT-6 Luna on OpenRouter first, then Claude Haiku 5.5 on LLM Gateway. They use separate accounts, so one running out of credits doesn't stop Genie. The evals may change this |
| Where to host? | Backend on Render, web app on Vercel. A request every 10 minutes keeps the free backend awake. Everything must stay up until 31 January |
| Enforce `open_hours` as well as `is_open`? | No, show a warning. The brief only names `is_open`, and strict hours could fail tests run at night |
| Add dishes from another city? | Search stays in the user's city. Adding by id is allowed, but ordering is refused, because food can't travel between cities. Adding stays possible because the organisers' tests use D0001 (Bengaluru) and their example user is in Pune |
| Does the budget cover the whole order? | Yes, the whole cart |
| Are there delivery fees or taxes? | No, the dataset has none, so the total is the sum of the items |
