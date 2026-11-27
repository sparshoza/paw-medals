import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from paw_medals.models import Challenge, Dog, Enrollment, Race, Run, Sandbox
from tests.integration.conftest import NOW, auth_headers

pytestmark = pytest.mark.integration

ADMIN = "/api/v1/admin"
Headers = dict[str, str]


@pytest.fixture
def headers(client: TestClient) -> Headers:
    return auth_headers(client)


@pytest.fixture
def sandbox(client: TestClient, db: Session, headers: Headers) -> Sandbox:
    row = db.query(Sandbox).order_by(Sandbox.created_at.desc()).first()
    assert row is not None
    return row


@pytest.fixture
def race(db: Session) -> Race:
    row = Race(
        slug="admin-5k",
        title="Admin 5K",
        distance_m=5000,
        window_start=NOW - timedelta(days=2),
        window_end=NOW + timedelta(days=2),
        medal_name="Marathon Medal",
    )
    db.add(row)
    db.flush()
    return row


_clock = [0]


def add_run(
    db: Session,
    race: Race,
    name: str,
    elapsed_s: int | None,
    *,
    sandbox_id: uuid.UUID | None,
    status: str = "ranked",
    flags: list[str] | None = None,
    division: str = "medium",
) -> Run:
    dog = Dog(
        sandbox_id=sandbox_id,
        name=name,
        breed="Beagle",
        weight_lb=30,
        birthdate=datetime(2020, 1, 1, tzinfo=UTC).date(),
    )
    db.add(dog)
    db.flush()
    _clock[0] += 1
    run = Run(
        sandbox_id=sandbox_id,
        race_id=race.id,
        dog_id=dog.id,
        division=division,
        senior=False,
        breed="Beagle",
        started_at=NOW - timedelta(hours=3),
        finished_at=NOW - timedelta(hours=2) + timedelta(seconds=_clock[0]),
        points=[],
        elapsed_s=elapsed_s,
        status=status,
        flags=flags or [],
    )
    db.add(run)
    db.flush()
    return run


def finished_enrollment(db: Session, sandbox: Sandbox, name: str = "Rex") -> Enrollment:
    challenge = Challenge(slug=f"c-{uuid.uuid4().hex[:8]}", title="100 Mile Challenge", goal_m=1)
    dog = Dog(
        sandbox_id=sandbox.id,
        name=name,
        breed="Beagle",
        weight_lb=30,
        birthdate=datetime(2020, 1, 1, tzinfo=UTC).date(),
    )
    db.add_all([challenge, dog])
    db.flush()
    row = Enrollment(
        sandbox_id=sandbox.id, dog_id=dog.id, challenge_id=challenge.id, finished_at=NOW
    )
    db.add(row)
    db.flush()
    return row


def decide(client: TestClient, headers: Headers, run: Run, approve: bool) -> Any:
    return client.post(
        f"{ADMIN}/runs/{run.id}/decision", json={"approve": approve}, headers=headers
    )


def board(client: TestClient, headers: Headers) -> list[str]:
    response = client.get("/api/v1/races/admin-5k/leaderboard", headers=headers)
    return [e["dog_name"] for e in response.json()["entries"]]


def queue(client: TestClient, headers: Headers) -> dict[str, Any]:
    response = client.get(f"{ADMIN}/fulfilment", headers=headers)
    assert response.status_code == 200, response.text
    return {e["id"]: e for e in response.json()}


def test_flagged_list_shows_only_own_flagged(
    client: TestClient, db: Session, headers: Headers, sandbox: Sandbox, race: Race
) -> None:
    mine = add_run(db, race, "Mine", 100, sandbox_id=sandbox.id, status="flagged", flags=["gps"])
    add_run(db, race, "Ranked", 200, sandbox_id=sandbox.id)
    add_run(db, race, "Seed", 300, sandbox_id=None, status="flagged")
    response = client.get(f"{ADMIN}/flagged-runs", headers=headers)
    assert response.status_code == 200
    assert [r["id"] for r in response.json()] == [str(mine.id)]
    assert response.json()[0]["flags"] == ["gps"]


def test_approve_puts_run_on_leaderboard(
    client: TestClient, db: Session, headers: Headers, sandbox: Sandbox, race: Race
) -> None:
    run = add_run(db, race, "Zoom", 100, sandbox_id=sandbox.id, status="flagged", flags=["gps"])
    assert board(client, headers) == []
    response = decide(client, headers, run, True)
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "ranked"
    assert response.json()["flags"] == ["gps", "approved"]
    assert board(client, headers) == ["Zoom"]


def test_reject_keeps_run_off_leaderboard(
    client: TestClient, db: Session, headers: Headers, sandbox: Sandbox, race: Race
) -> None:
    run = add_run(db, race, "Zoom", 100, sandbox_id=sandbox.id, status="flagged", flags=["gps"])
    response = decide(client, headers, run, False)
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "flagged"
    assert response.json()["flags"] == ["gps", "rejected"]
    assert board(client, headers) == []


def test_deciding_a_non_flagged_run_conflicts(
    client: TestClient, db: Session, headers: Headers, sandbox: Sandbox, race: Race
) -> None:
    ranked = add_run(db, race, "Done", 100, sandbox_id=sandbox.id)
    response = decide(client, headers, ranked, False)
    assert response.status_code == 409
    assert response.json()["type"] == "not-flagged"


def test_approving_without_elapsed_conflicts(
    client: TestClient, db: Session, headers: Headers, sandbox: Sandbox, race: Race
) -> None:
    run = add_run(db, race, "NoTime", None, sandbox_id=sandbox.id, status="flagged")
    assert decide(client, headers, run, True).status_code == 409


def test_other_sandbox_run_is_404(
    client: TestClient, db: Session, headers: Headers, race: Race
) -> None:
    other = Sandbox(expires_at=NOW + timedelta(days=1), write_count=0, client_hash="x")
    db.add(other)
    db.flush()
    run = add_run(db, race, "Theirs", 100, sandbox_id=other.id, status="flagged")
    assert decide(client, headers, run, True).status_code == 404
    seed = add_run(db, race, "Seed", 100, sandbox_id=None, status="flagged")
    assert decide(client, headers, seed, True).status_code == 404


def test_finished_enrollment_lists_three_items(
    client: TestClient, db: Session, headers: Headers, sandbox: Sandbox
) -> None:
    row = finished_enrollment(db, sandbox)
    entry = queue(client, headers)[str(row.id)]
    assert entry == {
        "kind": "enrollment",
        "id": str(row.id),
        "dog_name": "Rex",
        "title": "100 Mile Challenge",
        "items": ["medal", "collar-charm", "framed-print"],
        "shipped_at": None,
    }


def test_unfinished_enrollment_not_listed(
    client: TestClient, db: Session, headers: Headers, sandbox: Sandbox
) -> None:
    row = finished_enrollment(db, sandbox)
    row.finished_at = None
    db.flush()
    assert queue(client, headers) == {}


def test_non_podium_ranked_run_ships_medal_and_print(
    client: TestClient, db: Session, headers: Headers, sandbox: Sandbox, race: Race
) -> None:
    for i in range(3):
        add_run(db, race, f"Seed{i}", 100 + i, sandbox_id=None)
    slow = add_run(db, race, "Slow", 900, sandbox_id=sandbox.id)
    entry = queue(client, headers)[str(slow.id)]
    assert entry["kind"] == "run"
    assert entry["title"] == "Admin 5K"
    assert entry["items"] == ["race-medal", "framed-print"]
    assert len(queue(client, headers)) == 1  # seed rows never appear


def test_podium_run_adds_podium_print(
    client: TestClient, db: Session, headers: Headers, sandbox: Sandbox, race: Race
) -> None:
    fast = add_run(db, race, "Fast", 100, sandbox_id=sandbox.id)
    assert queue(client, headers)[str(fast.id)]["items"] == [
        "race-medal",
        "framed-print",
        "podium-print",
    ]


def test_flagged_and_open_runs_not_in_queue(
    client: TestClient, db: Session, headers: Headers, sandbox: Sandbox, race: Race
) -> None:
    add_run(db, race, "Flag", 100, sandbox_id=sandbox.id, status="flagged")
    add_run(db, race, "Open", None, sandbox_id=sandbox.id, status="open")
    assert queue(client, headers) == {}


def test_shipped_removes_from_pending_and_twice_conflicts(
    client: TestClient, db: Session, headers: Headers, sandbox: Sandbox, race: Race
) -> None:
    row = finished_enrollment(db, sandbox)
    run = add_run(db, race, "Fast", 100, sandbox_id=sandbox.id)
    for target in (row.id, run.id):
        url = f"{ADMIN}/fulfilment/{target}/shipped"
        first = client.post(url, headers=headers)
        assert first.status_code == 200, first.text
        assert first.json()["shipped_at"] is not None
        second = client.post(url, headers=headers)
        assert second.status_code == 409
        assert second.json()["type"] == "already-shipped"
    assert queue(client, headers) == {}


def test_ship_other_sandbox_or_unknown_is_404(
    client: TestClient, db: Session, headers: Headers, race: Race
) -> None:
    other = Sandbox(expires_at=NOW + timedelta(days=1), write_count=0, client_hash="x")
    db.add(other)
    db.flush()
    theirs = finished_enrollment(db, other)
    seed = add_run(db, race, "Seed", 100, sandbox_id=None)
    for target in (theirs.id, seed.id, uuid.uuid4()):
        response = client.post(f"{ADMIN}/fulfilment/{target}/shipped", headers=headers)
        assert response.status_code == 404


def test_admin_requires_session(client: TestClient) -> None:
    assert client.get(f"{ADMIN}/fulfilment").status_code == 401
    assert client.get(f"{ADMIN}/flagged-runs").status_code == 401
