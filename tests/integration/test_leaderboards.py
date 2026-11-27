import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from paw_medals.models import Dog, Race, Run, Sandbox
from tests.integration.conftest import NOW, auth_headers

pytestmark = pytest.mark.integration

SLUG = "board-5k"
URL = f"/api/v1/races/{SLUG}/leaderboard"
_clock = [0]


@pytest.fixture
def race(db: Session) -> Race:
    row = Race(
        slug=SLUG,
        title="Board 5K",
        distance_m=5000,
        window_start=NOW - timedelta(days=2),
        window_end=NOW + timedelta(days=2),
        medal_name="Marathon Medal",
    )
    db.add(row)
    db.flush()
    return row


def add_run(
    db: Session,
    race: Race,
    name: str,
    elapsed_s: int | None,
    *,
    sandbox_id: uuid.UUID | None = None,
    division: str = "medium",
    senior: bool = False,
    breed: str = "Beagle",
    status: str = "ranked",
) -> Run:
    dog = Dog(
        sandbox_id=sandbox_id,
        name=name,
        breed=breed,
        weight_lb=30,
        birthdate=datetime(2015, 1, 1, tzinfo=UTC).date(),
    )
    db.add(dog)
    db.flush()
    _clock[0] += 1
    run = Run(
        sandbox_id=sandbox_id,
        race_id=race.id,
        dog_id=dog.id,
        division=division,
        senior=senior,
        breed=breed,
        started_at=NOW - timedelta(hours=3),
        finished_at=NOW - timedelta(hours=2) + timedelta(seconds=_clock[0]),
        points=[],
        elapsed_s=elapsed_s,
        status=status,
        flags=[],
    )
    db.add(run)
    db.flush()
    return run


def entries(client: TestClient, headers: dict[str, str], board: str = "overall") -> list[Any]:
    response = client.get(URL, params={"board": board}, headers=headers)
    assert response.status_code == 200, response.text
    return list(response.json()["entries"])


def test_flagged_runs_excluded_from_leaderboard(
    client: TestClient, db: Session, race: Race
) -> None:
    add_run(db, race, "Fast", 100, status="flagged")
    add_run(db, race, "Open", None, status="open")
    ok = add_run(db, race, "Ok", 200)
    result = entries(client, auth_headers(client))
    assert [e["dog_name"] for e in result] == ["Ok"]
    assert result[0] == {
        "rank": 1,
        "run_id": str(ok.id),
        "mine": False,
        "dog_name": "Ok",
        "breed": "Beagle",
        "elapsed_s": 200,
        "badges": ["podium-medium-1", "best-in-breed"],
    }


def test_overall_is_raw_time_across_divisions(client: TestClient, db: Session, race: Race) -> None:
    add_run(db, race, "Tiny", 500, division="toy", breed="Chihuahua")
    add_run(db, race, "Big", 400, division="large", breed="Boxer")
    result = entries(client, auth_headers(client))
    assert [(e["rank"], e["dog_name"]) for e in result] == [(1, "Big"), (2, "Tiny")]


def test_senior_dog_on_division_and_senior_boards(
    client: TestClient, db: Session, race: Race
) -> None:
    add_run(db, race, "Elder", 300, division="small", senior=True, breed="Pug")
    add_run(db, race, "Pup", 100, division="small", breed="Pug")
    headers = auth_headers(client)
    division = entries(client, headers, "small")
    assert [e["dog_name"] for e in division] == ["Pup", "Elder"]
    senior = entries(client, headers, "senior")
    assert [e["dog_name"] for e in senior] == ["Elder"]
    elder = senior[0]
    assert elder["rank"] == 1
    assert set(elder["badges"]) == {"podium-small-2", "podium-senior-1"}
    assert "best-in-breed" not in elder["badges"]


def test_best_in_breed_tie_goes_to_earlier_finish(
    client: TestClient, db: Session, race: Race
) -> None:
    add_run(db, race, "First", 200)
    add_run(db, race, "Second", 200)
    by_name = {e["dog_name"]: e for e in entries(client, auth_headers(client))}
    assert "best-in-breed" in by_name["First"]["badges"]
    assert "best-in-breed" not in by_name["Second"]["badges"]


def test_other_visitors_sandbox_hidden_shared_and_own_visible(
    client: TestClient, db: Session, race: Race
) -> None:
    headers = auth_headers(client)
    own = db.query(Sandbox).order_by(Sandbox.created_at.desc()).first()
    assert own is not None
    other = Sandbox(expires_at=NOW + timedelta(days=1), write_count=0, client_hash="x")
    db.add(other)
    db.flush()
    add_run(db, race, "Seed", 300)
    add_run(db, race, "Mine", 310, sandbox_id=own.id)
    add_run(db, race, "Theirs", 100, sandbox_id=other.id)
    listed = [(e["dog_name"], e["mine"]) for e in entries(client, headers)]
    assert listed == [("Seed", False), ("Mine", True)]


def test_unknown_race_and_board(client: TestClient, race: Race) -> None:
    headers = auth_headers(client)
    missing = client.get("/api/v1/races/nope/leaderboard", headers=headers)
    assert missing.status_code == 404
    assert missing.json()["type"].endswith("not-found")
    assert client.get(URL, params={"board": "huge"}, headers=headers).status_code == 422
    assert client.get(URL).status_code == 401
