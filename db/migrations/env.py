"""Alembic environment.

The URL comes from `config.attributes["database_url"]` (set by tests) or from Settings
(`DATABASE_URL` environment variable or .env).
"""

from alembic import context
from sqlalchemy import create_engine, pool

from paw_medals.db import engine_from_settings, normalize_url
from paw_medals.models import Base
from paw_medals.settings import get_settings

config = context.config


def run_migrations() -> None:
    url = config.attributes.get("database_url")
    engine = (
        create_engine(normalize_url(url), poolclass=pool.NullPool)
        if url
        else engine_from_settings(get_settings())
    )
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=Base.metadata)
        with context.begin_transaction():
            context.run_migrations()


run_migrations()
