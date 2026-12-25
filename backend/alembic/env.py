"""Runs database migrations, using the same DATABASE_URL as the app."""

from logging.config import fileConfig

from alembic import context
from sqlalchemy import create_engine, pool

from app.db.models import Base
from app.db.session import get_database_url

if context.config.config_file_name:
    fileConfig(context.config.config_file_name, disable_existing_loggers=False)

if context.is_offline_mode():
    raise RuntimeError("Offline mode is not supported. Set DATABASE_URL instead.")

url = get_database_url()
if url is None:
    raise RuntimeError("DATABASE_URL is not set. Add it to backend/.env.")

engine = create_engine(url, poolclass=pool.NullPool)
with engine.connect() as connection:
    context.configure(connection=connection, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()
