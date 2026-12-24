# Twiggy Genie

This project is just getting started. Details on what it does and how to run it will be added here.

## Getting the code

```bash
git clone https://github.com/shiva-ajay/twiggy-genie.git
cd twiggy-genie
```

## Running the backend

You need [uv](https://docs.astral.sh/uv/getting-started/installation/), which installs the right Python version for you.

```bash
cd backend
cp .env.example .env    # then set DATABASE_URL
uv sync
uv run uvicorn app.main:app --reload
```

- Health check: http://localhost:8000/health
- API docs: http://localhost:8000/docs

Run the tests with `uv run pytest`.
