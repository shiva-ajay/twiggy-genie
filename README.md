# Twiggy Genie

This project is just getting started. Details on what it does and how to run it will be added here.

## Getting the code

```bash
git clone https://github.com/shiva-ajay/twiggy-genie.git
cd twiggy-genie
```

## Running the web app

You need [Node.js](https://nodejs.org) 22 or newer. Start the backend first (see below), then:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 and create an account. If the backend runs somewhere else, copy `.env.example` to `.env` and change `VITE_API_URL`. `npm run build` makes the files to deploy, in `frontend/dist`.

To test without logging in, set `VITE_SKIP_LOGIN=true` in `frontend/.env`. The app then opens as a new test user. This works only with `npm run dev`; the built app always shows the login page.

The design follows [SWIGGY_DESIGN_RULES.md](SWIGGY_DESIGN_RULES.md). All pictures are our own pixel art, drawn by the code in `frontend/art`. After changing that code, run `npm run art` to make the pictures again.

## Running the backend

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

### Getting a test token

```bash
curl -X POST http://localhost:8000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Pune", "budget": 500}'
```

This creates a fresh test user and returns `{"token": "..."}`. Send it as `Authorization: Bearer <token>`.

### Connecting an AI app (MCP)

The MCP server gives AI apps 8 tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order` and `cancel_order`. It uses Streamable HTTP at `/mcp`, and every request needs a token. Use the test token above, or log in and call `POST /api/auth/mcp-token` for a 30-day one.

**MCP Inspector**

```bash
npx @modelcontextprotocol/inspector --cli http://localhost:8000/mcp --transport http \
  --method tools/list --header "Authorization: Bearer <token>"
```

**Claude Code**

```bash
claude mcp add --transport http twiggy-genie http://localhost:8000/mcp \
  --header "Authorization: Bearer <token>"
```

**Cursor:** add this to `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:8000/mcp",
      "headers": { "Authorization": "Bearer <token>" }
    }
  }
}
```

Then ask: "Order me something spicy and vegetarian under 300 rupees." Your token works like a password, so never commit it.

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
