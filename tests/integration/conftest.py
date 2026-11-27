"""Integration fixtures: a migrated PostgreSQL database, once per session."""

import os
from collections.abc import Iterator
from contextlib import ExitStack
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from paw_medals.db import get_db, normalize_url
from paw_medals.main import create_app
from paw_medals.sandbox.auth import get_now
from paw_medals.settings import Settings, get_settings
from paw_medals.storage.blobs import MemoryBlobStore, get_blob_store
from tests.integration.pg import find_pg_bin, temporary_postgres

ROOT = Path(__file__).resolve().parents[2]
NOW = datetime(2026, 11, 27, 12, 0, tzinfo=UTC)


@pytest.fixture(scope="session")
def database_url() -> Iterator[str]:
    url = os.environ.get("TEST_DATABASE_URL")
    if url:
        if url == os.environ.get("DATABASE_URL"):
            pytest.fail("TEST_DATABASE_URL must not equal DATABASE_URL", pytrace=False)
        if "test" not in (make_url(url).database or ""):
            pytest.fail("TEST_DATABASE_URL database name must contain 'test'", pytrace=False)
        yield url
        return
    bin_dir = find_pg_bin()
    if bin_dir is None:
        pytest.skip("No PostgreSQL: set TEST_DATABASE_URL or PG_BIN to run integration tests")
    with ExitStack() as stack:
        yield stack.enter_context(temporary_postgres(bin_dir))


@pytest.fixture(scope="session")
def engine(database_url: str) -> Iterator[Engine]:
    config = Config(str(ROOT / "alembic.ini"))
    config.attributes["database_url"] = database_url
    command.upgrade(config, "head")
    eng = create_engine(normalize_url(database_url))
    yield eng
    eng.dispose()


@pytest.fixture
def db(engine: Engine) -> Iterator[Session]:
    """A session whose work is rolled back, so tests do not leak rows."""
    with engine.connect() as conn:
        outer = conn.begin()
        session = Session(bind=conn, join_transaction_mode="create_savepoint")
        try:
            yield session
        finally:
            session.close()
            outer.rollback()


def table_names(engine: Engine) -> set[str]:
    with engine.connect() as conn:
        rows = conn.execute(
            text("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'")
        )
        return {r[0] for r in rows}


@pytest.fixture
def settings() -> Settings:
    return Settings(
        database_url="postgresql://unused",
        jwt_secret="test-secret-test-secret-test-secret-1234",
        storage_backend="memory",
        r2_bucket="b",
        client_hash_salt="salt",
    )


@pytest.fixture
def blobs() -> MemoryBlobStore:
    return MemoryBlobStore()


@pytest.fixture
def client(db: Session, settings: Settings, blobs: MemoryBlobStore) -> Iterator[TestClient]:
    app = create_app()
    app.dependency_overrides[get_blob_store] = lambda: blobs
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_now] = lambda: NOW
    with TestClient(app) as c:
        yield c


def auth_headers(client: TestClient) -> dict[str, str]:
    """Start a demo session and return its bearer header."""
    response = client.post("/api/v1/sessions")
    assert response.status_code == 201, response.text
    return {"Authorization": f"Bearer {response.json()['token']}"}


def dog_body(**over: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "name": "Biscuit",
        "breed": "Beagle",
        "weight_lb": 30,
        "birthdate": "2020-01-01",
    }
    body.update(over)
    return body
