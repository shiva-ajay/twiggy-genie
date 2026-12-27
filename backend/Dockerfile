# Runs the backend: REST, MCP and Genie.
#   docker build -t twiggy-genie backend
#   docker run --rm --env-file backend/.env -p 8000:8000 twiggy-genie

FROM python:3.13-slim

# uv installs the exact package versions from uv.lock.
COPY --from=ghcr.io/astral-sh/uv:0.12.7 /uv /bin/uv

WORKDIR /backend

# Packages first: Docker reuses this slow step until uv.lock changes.
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-cache --compile-bytecode

COPY app ./app

# Not root, so a break-in could do less.
RUN useradd --no-create-home genie
USER genie

# Render chooses the port. On your own computer it is 8000.
# exec lets the server shut down properly when it is told to stop.
CMD ["sh", "-c", "exec .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
