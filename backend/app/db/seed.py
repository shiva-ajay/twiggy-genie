"""Load restaurants and dishes from dataset/ into the database.

Safe to run again: existing rows are updated, never duplicated.

    uv run python -m app.db.seed
"""

import asyncio
import json
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import BACKEND_DIR
from app.db.models import Base, Dish, Restaurant
from app.db.session import get_engine, get_session_factory

DATASET_DIR = BACKEND_DIR.parent / "dataset"
BATCH_SIZE = 500


def load_rows(file_name: str) -> list[dict[str, Any]]:
    return json.loads((DATASET_DIR / file_name).read_text(encoding="utf-8"))


async def upsert(
    session: AsyncSession, model: type[Base], rows: list[dict[str, Any]]
) -> None:
    """Insert new rows and update existing ones, matched by id."""
    statement = insert(model)
    updates = {
        column.name: statement.excluded[column.name]
        for column in model.__table__.columns
        if column.name != "id"
    }
    statement = statement.on_conflict_do_update(index_elements=["id"], set_=updates)
    for start in range(0, len(rows), BATCH_SIZE):
        await session.execute(statement, rows[start : start + BATCH_SIZE])


async def seed() -> dict[str, int]:
    """Load both files in one transaction: either everything is saved or nothing."""
    # Restaurants go first, because each dish points to one.
    sources = [(Restaurant, "restaurants.json"), (Dish, "dishes.json")]
    counts: dict[str, int] = {}
    async with get_session_factory().begin() as session:
        for model, file_name in sources:
            rows = load_rows(file_name)
            await upsert(session, model, rows)
            count = await session.scalar(select(func.count()).select_from(model))
            if count != len(rows):
                raise RuntimeError(
                    f"{model.__tablename__}: {count} rows in the database, "
                    f"but {len(rows)} in {file_name}. Nothing was saved."
                )
            counts[model.__tablename__] = count
    return counts


async def main() -> None:
    try:
        for table, count in (await seed()).items():
            print(f"{table}: {count} rows")
    finally:
        engine = get_engine()
        if engine is not None:
            await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
