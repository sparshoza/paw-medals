"""Discovery routes: a visitor can find their enrollments and runs without remembering ids."""

import uuid
from datetime import timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from paw_medals.models import Challenge, Enrollment, Race, Run
from paw_medals.routes.challenges import challenge_of
from paw_medals.seed.build import build_seed
from tests.integration.conftest import NOW, dog_body

pytestmark = pytest.mark.integration

API = "/api/v1"
Headers = dict[str, str]


def _session(client: TestClient) -> tuple[dict[str, Any], Headers]:
    response = client.post(f"{API}/sessions")
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body, {"Authorization": f"Bearer {body['token']}"}


def _race(db: Session, slug: str = "find-5k") -> Race:
    race = Race(
        slug=slug,
        title="Find 5K",
        distance_m=5000,
        window_start=NOW - timedelta(days=1),
        window_end=NOW + timedelta(days=1),
        medal_name="Find Medal",
    )
    db.add(race)
    db.flush()
    return race


def _start_run(client: TestClient, headers: Headers, slug: str) -> dict[str, Any]:
    dog = client.post(f"{API}/dogs", json=dog_body(name="Pip"), headers=headers).json()
    response = client.post(f"{API}/races/{slug}/runs", json={"dog_id": dog["id"]}, headers=headers)
    assert response.status_code == 201, response.text
    return {**response.json(), "dog_id": dog["id"]}


def test_demo_session_finds_persona_race_and_leaderboard(client: TestClient, db: Session) -> None:
    build_seed(db, NOW)
    db.flush()

    body, headers = _session(client)

    assert body["persona_enrollment_id"] is not None
    enrollments = client.get(f"{API}/enrollments", headers=headers)
    assert enrollments.status_code == 200, enrollments.text
    [persona] = enrollments.json()
    assert persona == {
        "id": body["persona_enrollment_id"],
        "challenge_slug": "miles-100",
        "title": "100 Mile Challenge",
        "dog_id": body["persona_dog_id"],
        "progress_m": 100423,
        "goal_m": 160934,
        "stamps_earned": 6,
        "stamps_total": 10,
        "finished_at": None,
    }

    races = client.get(f"{API}/races", params={"state": "open"}, headers=headers).json()
    assert len(races) == 1
    board = client.get(f"{API}/races/{races[0]['slug']}/leaderboard", headers=headers).json()
    assert board["entries"]
    assert all(e["mine"] is False and e["run_id"] for e in board["entries"])


def test_session_without_persona_has_null_enrollment(client: TestClient) -> None:
    body, _ = _session(client)
    assert body["persona_dog_id"] is None
    assert body["persona_enrollment_id"] is None


def test_enrollments_list_only_the_callers(client: TestClient, db: Session) -> None:
    db.add(Challenge(slug="miles-find", title="Find Challenge", goal_m=20000))
    db.flush()
    _, headers = _session(client)
    _, other = _session(client)
    dog = client.post(f"{API}/dogs", json=dog_body(), headers=headers).json()
    enrolled = client.post(
        f"{API}/challenges/miles-find/enroll", json={"dog_id": dog["id"]}, headers=headers
    ).json()

    mine = client.get(f"{API}/enrollments", headers=headers).json()
    assert [e["id"] for e in mine] == [enrolled["id"]]
    assert mine[0]["title"] == "Find Challenge"
    assert mine[0]["stamps_total"] == 1
    assert client.get(f"{API}/enrollments", headers=other).json() == []
    assert client.get(f"{API}/enrollments").status_code == 401


def test_runs_list_and_detail(client: TestClient, db: Session) -> None:
    race = _race(db)
    _, headers = _session(client)
    _, other = _session(client)
    run = _start_run(client, headers, race.slug)

    listed = client.get(f"{API}/runs", headers=headers)
    assert listed.status_code == 200, listed.text
    assert listed.json() == [
        {
            "id": run["id"],
            "race_slug": "find-5k",
            "race_title": "Find 5K",
            "dog_id": run["dog_id"],
            "status": "open",
            "started_at": run["started_at"],
            "finished_at": None,
            "distance_m": None,
            "elapsed_s": None,
        }
    ]
    assert client.get(f"{API}/runs", headers=other).json() == []

    detail = client.get(f"{API}/runs/{run['id']}", headers=headers)
    assert detail.status_code == 200, detail.text
    assert detail.json() == {
        "id": run["id"],
        "division": run["division"],
        "senior": run["senior"],
        "started_at": run["started_at"],
        "status": "open",
        "distance_m": None,
        "elapsed_s": None,
        "flags": [],
    }
    hidden = client.get(f"{API}/runs/{run['id']}", headers=other)
    assert (hidden.status_code, hidden.json()["type"]) == (404, "not-found")
    assert client.get(f"{API}/runs/{uuid.uuid4()}", headers=headers).status_code == 404


def test_seeded_run_detail_is_not_the_callers(client: TestClient, db: Session) -> None:
    build_seed(db, NOW)
    db.flush()
    _, headers = _session(client)
    seeded = db.scalars(select(Run).where(Run.sandbox_id.is_(None))).first()
    assert seeded is not None
    assert client.get(f"{API}/runs/{seeded.id}", headers=headers).status_code == 404


def test_leaderboard_marks_callers_runs(client: TestClient, db: Session) -> None:
    race = _race(db)
    _, headers = _session(client)
    run = _start_run(client, headers, race.slug)
    stored = db.get(Run, uuid.UUID(run["id"]))
    assert stored is not None
    stored.status, stored.elapsed_s, stored.finished_at = "ranked", 1500, NOW
    db.flush()

    entries = client.get(f"{API}/races/{race.slug}/leaderboard", headers=headers).json()["entries"]
    assert [(e["run_id"], e["mine"]) for e in entries] == [(run["id"], True)]


def test_missing_challenge_fails_loudly(db: Session) -> None:
    """Goal lookups never fall back to 0: a lost challenge row is a server error."""
    orphan = Enrollment(sandbox_id=uuid.uuid4(), dog_id=uuid.uuid4(), challenge_id=uuid.uuid4())
    with pytest.raises(LookupError):
        challenge_of(db, orphan)
