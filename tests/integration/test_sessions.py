import uuid
from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from paw_medals.db import get_db
from paw_medals.main import create_app
from paw_medals.models import Challenge, Dog, Enrollment, Sandbox, Walk
from paw_medals.problems import MEDIA_TYPE
from paw_medals.sandbox.auth import (
    MAX_WRITES_PER_SANDBOX,
    count_write,
    current_sandbox,
    get_now,
    issue_token,
)
from paw_medals.sandbox.service import (
    MAX_SESSIONS_PER_CLIENT_PER_HOUR,
    PERSONA_CHALLENGE_SLUG,
    PERSONA_WALKS,
    purge_expired,
)
from paw_medals.settings import Settings, get_settings

pytestmark = pytest.mark.integration


class Clock:
    def __init__(self) -> None:
        self.value = datetime.now(UTC)

    def __call__(self) -> datetime:
        return self.value


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def settings() -> Settings:
    return Settings(
        database_url="postgresql://unused", jwt_secret="test-secret-test-secret-test-secret-1234",
        storage_backend="memory", r2_bucket="b", client_hash_salt="salt",
    )  # fmt: skip


@pytest.fixture
def client(db: Session, clock: Clock, settings: Settings) -> Iterator[TestClient]:
    app: FastAPI = create_app()

    @app.post("/api/v1/_t/dogs", status_code=201)
    def add_dog(
        sandbox: Sandbox = Depends(current_sandbox),
        _: None = Depends(count_write),
        session: Session = Depends(get_db),
    ) -> dict[str, str]:
        dog = Dog(
            sandbox_id=sandbox.id, name="Rex", breed="Beagle", weight_lb=20.0,
            birthdate=date(2020, 1, 1), is_demo_persona=False,
        )  # fmt: skip
        session.add(dog)
        session.flush()
        return {"id": str(dog.id)}

    @app.get("/api/v1/_t/dogs")
    def list_dogs(
        sandbox: Sandbox = Depends(current_sandbox), session: Session = Depends(get_db)
    ) -> list[str]:
        rows = session.scalars(select(Dog.name).where(Dog.sandbox_id == sandbox.id))
        return list(rows)

    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_now] = lambda: clock()
    with TestClient(app) as c:
        yield c


def _persona(db: Session) -> Dog:
    persona = Dog(
        sandbox_id=None, name="Maple", breed="Border Collie", weight_lb=40.0,
        birthdate=date(2019, 5, 5), is_demo_persona=True,
    )  # fmt: skip
    db.add(persona)
    db.add(Challenge(slug=PERSONA_CHALLENGE_SLUG, title="Demo", goal_m=160934))
    db.flush()
    return persona


def _login(client: TestClient) -> dict[str, Any]:
    response = client.post("/api/v1/sessions")
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body


def _auth(body: dict[str, Any]) -> dict[str, str]:
    return {"Authorization": f"Bearer {body['token']}"}


def test_create_session_returns_token_and_persona(client: TestClient, db: Session) -> None:
    persona = _persona(db)

    body = _login(client)

    assert set(body) == {"token", "expires_at", "persona_dog_id", "persona_enrollment_id"}
    assert body["persona_dog_id"] != str(persona.id)
    copy = db.get(Dog, body["persona_dog_id"])
    assert copy is not None
    assert (copy.name, copy.breed, copy.is_demo_persona) == ("Maple", "Border Collie", False)
    sandbox = db.scalars(select(Sandbox)).one()
    assert copy.sandbox_id == sandbox.id
    assert sandbox.client_hash and sandbox.client_hash != "testclient"
    enrollments = db.scalars(select(Enrollment).where(Enrollment.dog_id == copy.id)).all()
    walks = db.scalars(select(Walk).where(Walk.dog_id == copy.id)).all()
    assert len(enrollments) == 1 and enrollments[0].sandbox_id == sandbox.id
    assert body["persona_enrollment_id"] == str(enrollments[0].id)
    assert len(walks) >= 2 and all(w.sandbox_id == sandbox.id for w in walks)
    # the seed persona itself is untouched
    assert db.scalar(select(func.count()).select_from(Walk).where(Walk.dog_id == persona.id)) == 0


def test_create_session_without_persona_has_null_persona(client: TestClient) -> None:
    assert _login(client)["persona_dog_id"] is None


def test_token_authenticates_and_bad_token_is_invalid(client: TestClient) -> None:
    body = _login(client)
    assert client.get("/api/v1/_t/dogs", headers=_auth(body)).status_code == 200

    for headers in ({}, {"Authorization": "Bearer nope"}, {"Authorization": "Basic x"}):
        response = client.get("/api/v1/_t/dogs", headers=headers)
        assert response.status_code == 401
        assert response.headers["content-type"].startswith(MEDIA_TYPE)
        assert response.json()["type"] == "invalid-token"


def test_expired_token_returns_401_session_expired(client: TestClient, clock: Clock) -> None:
    body = _login(client)
    clock.value = datetime.fromisoformat(body["expires_at"]) + timedelta(seconds=1)

    response = client.get("/api/v1/_t/dogs", headers=_auth(body))

    assert response.status_code == 401
    assert response.json()["type"] == "session-expired"


def test_purged_sandbox_token_is_session_expired(client: TestClient, db: Session) -> None:
    body = _login(client)
    db.execute(delete(Sandbox))

    response = client.get("/api/v1/_t/dogs", headers=_auth(body))

    assert response.status_code == 401
    assert response.json()["type"] == "session-expired"


def test_write_limit_returns_429(client: TestClient, db: Session) -> None:
    body = _login(client)
    sandbox = db.scalars(select(Sandbox)).one()
    sandbox.write_count = MAX_WRITES_PER_SANDBOX - 1
    db.flush()

    assert client.post("/api/v1/_t/dogs", headers=_auth(body)).status_code == 201
    response = client.post("/api/v1/_t/dogs", headers=_auth(body))

    assert response.status_code == 429
    assert response.json()["type"] == "sandbox-limit"


def test_session_rate_limit_per_client(client: TestClient, clock: Clock) -> None:
    for _ in range(MAX_SESSIONS_PER_CLIENT_PER_HOUR):
        assert client.post("/api/v1/sessions").status_code == 201

    response = client.post("/api/v1/sessions")
    assert response.status_code == 429
    assert response.json()["type"] == "rate-limited"

    clock.value += timedelta(hours=1, seconds=1)
    assert client.post("/api/v1/sessions").status_code == 201


def test_wrong_secret_token_is_invalid(client: TestClient) -> None:
    forged = issue_token(uuid.uuid4(), datetime.now(UTC) + timedelta(hours=1), "x" * 40)

    response = client.get("/api/v1/_t/dogs", headers={"Authorization": f"Bearer {forged}"})

    assert response.status_code == 401
    assert response.json()["type"] == "invalid-token"


def test_rate_limit_uses_configured_ip_header(client: TestClient, settings: Settings) -> None:
    settings.client_ip_header = "x-forwarded-for"
    first = {"X-Forwarded-For": "1.1.1.1, 10.0.0.1"}
    for _ in range(MAX_SESSIONS_PER_CLIENT_PER_HOUR):
        assert client.post("/api/v1/sessions", headers=first).status_code == 201

    assert client.post("/api/v1/sessions", headers=first).status_code == 429
    # a different first hop is a different client, even through the same proxy
    other = {"X-Forwarded-For": "2.2.2.2, 10.0.0.1"}
    assert client.post("/api/v1/sessions", headers=other).status_code == 201
    # header absent: falls back to the socket peer
    assert client.post("/api/v1/sessions").status_code == 201


def test_ip_header_ignored_when_not_configured(client: TestClient) -> None:
    for i in range(MAX_SESSIONS_PER_CLIENT_PER_HOUR):
        headers = {"X-Forwarded-For": f"3.3.3.{i}"}
        assert client.post("/api/v1/sessions", headers=headers).status_code == 201

    headers = {"X-Forwarded-For": "4.4.4.4"}
    assert client.post("/api/v1/sessions", headers=headers).status_code == 429


def test_sandboxes_are_isolated(client: TestClient) -> None:
    a, b = _login(client), _login(client)

    assert client.post("/api/v1/_t/dogs", headers=_auth(a)).status_code == 201

    assert client.get("/api/v1/_t/dogs", headers=_auth(a)).json() == ["Rex"]
    assert client.get("/api/v1/_t/dogs", headers=_auth(b)).json() == []


def test_purge_expired_removes_rows(client: TestClient, db: Session, clock: Clock) -> None:
    persona = _persona(db)
    old = _login(client)
    clock.value += timedelta(hours=23)
    fresh = _login(client)

    removed = purge_expired(db, clock.value + timedelta(hours=2))
    db.expire_all()

    assert removed == 1
    assert db.scalar(select(func.count()).select_from(Sandbox)) == 1
    assert db.get(Dog, old["persona_dog_id"]) is None
    assert db.get(Dog, fresh["persona_dog_id"]) is not None
    assert db.scalar(select(func.count()).select_from(Enrollment)) == 1
    assert db.scalar(select(func.count()).select_from(Walk)) == len(PERSONA_WALKS)
    assert db.get(Dog, persona.id) is not None
