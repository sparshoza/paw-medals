import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from paw_medals.models import Challenge, Enrollment, Sandbox, Selfie, Walk
from paw_medals.sandbox.auth import get_now
from tests.integration.conftest import NOW, auth_headers, dog_body

pytestmark = pytest.mark.integration

MILE = 1609.344
TODAY = NOW.date().isoformat()
YESTERDAY = (NOW.date() - timedelta(days=1)).isoformat()
GOAL = 160934


@pytest.fixture
def challenge(db: Session) -> Challenge:
    row = Challenge(slug="hundred-mile-club", title="100 Mile Club", goal_m=GOAL)
    db.add(row)
    db.flush()
    return row


@pytest.fixture
def headers(client: TestClient) -> dict[str, str]:
    return auth_headers(client)


def _dog(client: TestClient, headers: dict[str, str], name: str = "Biscuit") -> str:
    response = client.post("/api/v1/dogs", json=dog_body(name=name), headers=headers)
    return str(response.json()["id"])


def _enroll(client: TestClient, headers: dict[str, str], dog_id: str) -> str:
    response = client.post(
        "/api/v1/challenges/hundred-mile-club/enroll", json={"dog_id": dog_id}, headers=headers
    )
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


def _walk_body(dog_id: str, **over: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "dog_id": dog_id,
        "distance_m": 3000,
        "walked_on": TODAY,
        "source": "manual",
    }
    body.update(over)
    return body


def _seed_walk(db: Session, dog_id: str, meters: int, walked_on: Any) -> None:
    sandbox_id = db.scalars(select(Sandbox.id)).first()
    db.add(
        Walk(
            sandbox_id=sandbox_id,
            dog_id=uuid.UUID(dog_id),
            source="tracked",
            distance_m=meters,
            credited_m=meters,
            walked_on=walked_on,
            flagged=False,
        )
    )
    db.flush()


def test_list_challenges(client: TestClient, challenge: Challenge, headers: dict[str, str]) -> None:
    response = client.get("/api/v1/challenges", headers=headers)
    assert response.status_code == 200
    assert {
        "slug": "hundred-mile-club",
        "title": "100 Mile Club",
        "goal_m": GOAL,
    } in response.json()


def test_enroll_twice_conflicts(
    client: TestClient, challenge: Challenge, headers: dict[str, str]
) -> None:
    dog_id = _dog(client, headers)
    _enroll(client, headers, dog_id)
    again = client.post(
        "/api/v1/challenges/hundred-mile-club/enroll", json={"dog_id": dog_id}, headers=headers
    )
    assert again.status_code == 409
    assert again.json()["type"] == "already-enrolled"


def test_enroll_unknown_challenge_or_dog_404(
    client: TestClient, challenge: Challenge, headers: dict[str, str]
) -> None:
    dog_id = _dog(client, headers)
    r = client.post("/api/v1/challenges/nope/enroll", json={"dog_id": dog_id}, headers=headers)
    assert (r.status_code, r.json()["type"]) == (404, "not-found")
    r = client.post(
        "/api/v1/challenges/hundred-mile-club/enroll",
        json={"dog_id": str(uuid.uuid4())},
        headers=headers,
    )
    assert (r.status_code, r.json()["type"]) == (404, "not-found")


def test_manual_walk_over_8_miles_is_flagged(client: TestClient, headers: dict[str, str]) -> None:
    dog_id = _dog(client, headers)
    big = client.post("/api/v1/walks", json=_walk_body(dog_id, distance_m=13000), headers=headers)
    assert big.status_code == 201, big.text
    assert big.json() == {"credited_m": 13000, "flagged": True}
    edge = client.post(
        "/api/v1/walks",
        json=_walk_body(dog_id, distance_m=12875, walked_on=YESTERDAY),
        headers=headers,
    )
    assert edge.json()["flagged"] is False
    tracked = client.post(
        "/api/v1/walks",
        json=_walk_body(dog_id, distance_m=14000, source="tracked", walked_on="2026-11-20"),
        headers=headers,
    )
    assert tracked.json() == {"credited_m": 14000, "flagged": False}


def test_two_walks_same_day_respect_cap(client: TestClient, headers: dict[str, str]) -> None:
    dog_id = _dog(client, headers)
    credited = []
    for meters in (12000, 8000, 100):
        walk = _walk_body(dog_id, distance_m=meters)
        response = client.post("/api/v1/walks", json=walk, headers=headers)
        credited.append(response.json()["credited_m"])
    assert credited == [12000, 4093, 0]


@pytest.mark.parametrize(
    "over",
    [
        {"distance_m": 0},
        {"distance_m": -5},
        {"distance_m": 100001},
        {"walked_on": (NOW.date() + timedelta(days=2)).isoformat()},
        {"source": "gps"},
    ],
)
def test_walk_validation(client: TestClient, headers: dict[str, str], over: dict[str, Any]) -> None:
    dog_id = _dog(client, headers)
    response = client.post("/api/v1/walks", json=_walk_body(dog_id, **over), headers=headers)
    assert response.status_code == 422
    assert response.json()["type"] == "validation-error"


def test_walk_for_unknown_dog_404(client: TestClient, headers: dict[str, str]) -> None:
    response = client.post("/api/v1/walks", json=_walk_body(str(uuid.uuid4())), headers=headers)
    assert (response.status_code, response.json()["type"]) == (404, "not-found")


def test_progress_and_stamps(
    client: TestClient, challenge: Challenge, headers: dict[str, str], db: Session
) -> None:
    dog_id = _dog(client, headers)
    enrollment_id = _enroll(client, headers, dog_id)
    seeded = round(62.4 * MILE)
    _seed_walk(db, dog_id, seeded, NOW.date())
    # A walk from before enrollment does not count.
    _seed_walk(db, dog_id, 9000, NOW.date() - timedelta(days=3))

    response = client.get(f"/api/v1/enrollments/{enrollment_id}", headers=headers)
    assert response.status_code == 200
    assert response.json() == {
        "progress_m": seeded,
        "goal_m": GOAL,
        "stamps_earned": 6,
        "stamps_total": 10,
        "finished_at": None,
    }


def test_enrollment_hidden_from_other_sandbox(
    client: TestClient, challenge: Challenge, headers: dict[str, str]
) -> None:
    enrollment_id = _enroll(client, headers, _dog(client, headers))
    other = auth_headers(client)
    assert client.get(f"/api/v1/enrollments/{enrollment_id}", headers=other).status_code == 404


def _selfie(db: Session, enrollment_id: str, kind: str = "finish") -> Selfie:
    row = Selfie(
        sandbox_id=db.scalars(select(Sandbox.id)).first(),
        enrollment_id=uuid.UUID(enrollment_id),
        kind=kind,
        storage_key="k",
        taken_at=NOW,
    )
    db.add(row)
    db.flush()
    return row


def test_finish_requires_goal_and_finish_selfie(
    client: TestClient, challenge: Challenge, headers: dict[str, str], db: Session
) -> None:
    dog_id = _dog(client, headers)
    eid = _enroll(client, headers, dog_id)
    selfie = _selfie(db, eid)
    url = f"/api/v1/enrollments/{eid}/finish"

    early = client.post(url, json={"selfie_id": str(selfie.id)}, headers=headers)
    assert (early.status_code, early.json()["type"]) == (409, "not-finished")

    _seed_walk(db, dog_id, GOAL, NOW.date())

    start = _selfie(db, eid, kind="start")
    unknown = client.post(url, json={"selfie_id": str(uuid.uuid4())}, headers=headers)
    wrong_kind = client.post(url, json={"selfie_id": str(start.id)}, headers=headers)
    assert [(r.status_code, r.json()["type"]) for r in (unknown, wrong_kind)] == [
        (422, "bad-selfie")
    ] * 2

    ok = client.post(url, json={"selfie_id": str(selfie.id)}, headers=headers)
    assert ok.status_code == 200, ok.text
    assert ok.json()["finished_at"] is not None
    row = db.get(Enrollment, uuid.UUID(eid))
    assert row is not None
    assert row.finish_selfie_id == selfie.id
    assert row.finished_at == NOW

    again = client.post(url, json={"selfie_id": str(selfie.id)}, headers=headers)
    assert (again.status_code, again.json()["type"]) == (409, "already-finished")


def test_finish_rejects_selfie_of_other_enrollment(
    client: TestClient, challenge: Challenge, headers: dict[str, str], db: Session
) -> None:
    dog_id = _dog(client, headers)
    other_dog = _dog(client, headers, name="Rex")
    mine = _enroll(client, headers, dog_id)
    theirs = _enroll(client, headers, other_dog)
    _seed_walk(db, dog_id, GOAL, NOW.date())
    foreign = _selfie(db, theirs)
    response = client.post(
        f"/api/v1/enrollments/{mine}/finish", json={"selfie_id": str(foreign.id)}, headers=headers
    )
    assert (response.status_code, response.json()["type"]) == (422, "bad-selfie")


def test_walk_dated_tomorrow_accepted_at_noon_utc(
    client: TestClient, headers: dict[str, str]
) -> None:
    """At 12:00 UTC it is already tomorrow from UTC+12 onward, up to 14 hours ahead."""
    assert (NOW.hour, NOW.tzinfo) == (12, UTC)
    dog_id = _dog(client, headers)
    tomorrow = (NOW.date() + timedelta(days=1)).isoformat()
    response = client.post(
        "/api/v1/walks", json=_walk_body(dog_id, walked_on=tomorrow), headers=headers
    )
    assert response.status_code == 201, response.text


def test_walk_from_the_day_before_an_early_enrollment_counts(
    client: TestClient, challenge: Challenge, headers: dict[str, str], db: Session
) -> None:
    """Enrolled at 01:00 UTC, which is still the previous evening in the Americas."""
    early = datetime(2026, 11, 27, 1, 0, tzinfo=UTC)
    client.app.dependency_overrides[get_now] = lambda: early  # type: ignore[attr-defined]
    dog_id = _dog(client, headers)
    enrollment_id = _enroll(client, headers, dog_id)
    _seed_walk(db, dog_id, 5000, date(2026, 11, 26))
    _seed_walk(db, dog_id, 7000, date(2026, 11, 25))  # two days before: not counted

    response = client.get(f"/api/v1/enrollments/{enrollment_id}", headers=headers)
    assert response.json()["progress_m"] == 5000
