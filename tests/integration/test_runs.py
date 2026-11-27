import json
import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from paw_medals.models import Race, Run, Selfie
from paw_medals.sandbox.auth import get_now
from tests.integration.conftest import auth_headers, dog_body

pytestmark = pytest.mark.integration

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "tracks"
WINDOW_START = datetime(2026, 11, 21, 0, 0, tzinfo=UTC)
WINDOW_END = datetime(2026, 11, 23, 0, 0, tzinfo=UTC)
TRACK_START = datetime(2026, 11, 21, 14, 0, tzinfo=UTC)
RUN_START = TRACK_START - timedelta(minutes=1)
RUN_END = TRACK_START + timedelta(hours=1)
SLUG = "november-5k"
RACES = "/api/v1/races"

StartRun = Callable[..., dict[str, Any]]
Headers = dict[str, str]


def _set_clock(client: TestClient, moment: datetime) -> None:
    client.app.dependency_overrides[get_now] = lambda: moment  # type: ignore[attr-defined]


def _track(name: str) -> list[dict[str, Any]]:
    data = json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))
    points: list[dict[str, Any]] = data["points"]
    return points


@pytest.fixture
def race(db: Session) -> Race:
    row = Race(
        slug=SLUG,
        title="November 5K",
        distance_m=5000,
        window_start=WINDOW_START,
        window_end=WINDOW_END,
        medal_name="Marathon Medal",
    )
    db.add(row)
    db.flush()
    return row


@pytest.fixture
def headers(client: TestClient) -> Headers:
    return auth_headers(client)


@pytest.fixture
def start_run(client: TestClient, race: Race, headers: Headers) -> StartRun:
    def start(**over: Any) -> dict[str, Any]:
        _set_clock(client, RUN_START)
        dog = client.post("/api/v1/dogs", json=dog_body(**over), headers=headers).json()
        response = client.post(f"{RACES}/{SLUG}/runs", json={"dog_id": dog["id"]}, headers=headers)
        assert response.status_code == 201, response.text
        return {**response.json(), "dog_id": dog["id"]}

    return start


def _selfie(db: Session, run_id: str, kind: str, taken_at: datetime) -> None:
    run = db.get(Run, uuid.UUID(run_id))
    assert run is not None
    db.add(
        Selfie(
            sandbox_id=run.sandbox_id,
            run_id=run.id,
            kind=kind,
            storage_key="k",
            taken_at=taken_at,
        )
    )
    db.flush()


def _both_selfies(db: Session, run_id: str) -> None:
    _selfie(db, run_id, "start", RUN_START + timedelta(seconds=30))
    _selfie(db, run_id, "finish", RUN_END - timedelta(minutes=1))


def _post_points(
    client: TestClient, headers: Headers, run_id: str, points: list[dict[str, Any]]
) -> Any:
    return client.post(f"/api/v1/runs/{run_id}/points", json={"points": points}, headers=headers)


def _finish(client: TestClient, headers: Headers, run_id: str) -> Any:
    _set_clock(client, RUN_END)
    return client.post(f"/api/v1/runs/{run_id}/finish", headers=headers)


def _stored(db: Session, run_id: str) -> Run:
    run = db.get(Run, uuid.UUID(run_id))
    assert run is not None
    return run


def test_list_races_by_state(client: TestClient, race: Race, headers: Headers) -> None:
    _set_clock(client, RUN_START)
    open_now = client.get(f"{RACES}?state=open", headers=headers)
    past_now = client.get(f"{RACES}?state=past", headers=headers)
    assert [r["slug"] for r in open_now.json()] == [SLUG]
    assert past_now.json() == []
    assert set(open_now.json()[0]) == {
        "slug",
        "title",
        "distance_m",
        "window_start",
        "window_end",
        "medal_name",
    }

    _set_clock(client, WINDOW_END)
    assert client.get(f"{RACES}?state=open", headers=headers).json() == []
    past = client.get(f"{RACES}?state=past", headers=headers)
    assert [r["slug"] for r in past.json()] == [SLUG]
    assert client.get(f"{RACES}?state=soon", headers=headers).status_code == 422


def test_start_run_returns_frozen_fields(start_run: StartRun) -> None:
    run = start_run()
    assert (run["division"], run["senior"], run["status"]) == ("medium", False, "open")
    assert run["started_at"].startswith("2026-11-21T13:59:00")


@pytest.mark.parametrize("moment", [WINDOW_START - timedelta(seconds=1), WINDOW_END])
def test_run_outside_window_rejected(
    client: TestClient, race: Race, headers: Headers, moment: datetime
) -> None:
    dog = client.post("/api/v1/dogs", json=dog_body(), headers=headers).json()
    _set_clock(client, moment)
    response = client.post(f"{RACES}/{SLUG}/runs", json={"dog_id": dog["id"]}, headers=headers)
    assert (response.status_code, response.json()["type"]) == (409, "window-closed")


def test_second_run_by_dog_conflicts(
    client: TestClient, headers: Headers, start_run: StartRun
) -> None:
    run = start_run()
    again = client.post(f"{RACES}/{SLUG}/runs", json={"dog_id": run["dog_id"]}, headers=headers)
    assert (again.status_code, again.json()["type"]) == (409, "already-entered")


def test_start_unknown_race_or_dog_404(client: TestClient, race: Race, headers: Headers) -> None:
    dog = client.post("/api/v1/dogs", json=dog_body(), headers=headers).json()
    _set_clock(client, RUN_START)
    missing_race = client.post(f"{RACES}/nope/runs", json={"dog_id": dog["id"]}, headers=headers)
    missing_dog = client.post(
        f"{RACES}/{SLUG}/runs", json={"dog_id": str(uuid.uuid4())}, headers=headers
    )
    assert [(r.status_code, r.json()["type"]) for r in (missing_race, missing_dog)] == [
        (404, "not-found")
    ] * 2


def test_senior_frozen_on_window_start_date(
    client: TestClient, race: Race, headers: Headers
) -> None:
    # Turns eight the day after the window opens, so not senior for this race.
    body = dog_body(birthdate="2018-11-22")
    dog = client.post("/api/v1/dogs", json=body, headers=headers).json()
    _set_clock(client, datetime(2026, 11, 22, 12, 0, tzinfo=UTC))  # after the birthday
    run = client.post(f"{RACES}/{SLUG}/runs", json={"dog_id": dog["id"]}, headers=headers)
    assert run.status_code == 201, run.text
    assert run.json()["senior"] is False


def test_division_frozen_at_start(
    client: TestClient, headers: Headers, db: Session, start_run: StartRun
) -> None:
    run = start_run(weight_lb=30)
    patched = client.patch(f"/api/v1/dogs/{run['dog_id']}", json={"weight_lb": 60}, headers=headers)
    assert patched.json()["division"] == "large"
    _both_selfies(db, run["id"])
    _post_points(client, headers, run["id"], _track("good_5k"))

    response = _finish(client, headers, run["id"])

    assert response.status_code == 200, response.text
    assert response.json()["division"] == "medium"
    stored = _stored(db, run["id"])
    assert (stored.division, stored.breed) == ("medium", "Beagle")


def test_points_resend_is_idempotent(
    client: TestClient, headers: Headers, db: Session, start_run: StartRun
) -> None:
    run = start_run()
    batch = _track("good_5k")[:50]
    first = _post_points(client, headers, run["id"], batch)
    second = _post_points(client, headers, run["id"], batch)
    assert (first.status_code, first.json()) == (200, {"accepted": 50})
    assert (second.status_code, second.json()) == (200, {"accepted": 0})
    stored = _stored(db, run["id"])
    assert len(stored.points) == 50
    assert stored.points[0] == {"t": "2026-11-21T14:00:00+00:00", "lat": 51.5, "lon": -0.12}


def test_points_merge_out_of_order_batches(
    client: TestClient, headers: Headers, db: Session, start_run: StartRun
) -> None:
    run = start_run()
    track = _track("good_5k")
    _post_points(client, headers, run["id"], track[100:200])
    _post_points(client, headers, run["id"], track[:150])
    stored = _stored(db, run["id"])
    assert len(stored.points) == 200
    times = [p["t"] for p in stored.points]
    assert times == sorted(times)


def test_points_after_window_plus_two_hours_rejected(
    client: TestClient, headers: Headers, start_run: StartRun
) -> None:
    run = start_run()
    edge = WINDOW_END + timedelta(hours=2)
    late = edge + timedelta(seconds=1)
    ok = _post_points(client, headers, run["id"], [{"t": edge.isoformat(), "lat": 1, "lon": 1}])
    bad = _post_points(client, headers, run["id"], [{"t": late.isoformat(), "lat": 1, "lon": 1}])
    assert ok.status_code == 200, ok.text
    assert (bad.status_code, bad.json()["type"]) == (422, "out-of-window")


def test_points_before_start_rejected(
    client: TestClient, headers: Headers, start_run: StartRun
) -> None:
    run = start_run()
    early = (RUN_START - timedelta(seconds=1)).isoformat()
    bad = _post_points(client, headers, run["id"], [{"t": early, "lat": 1, "lon": 1}])
    assert (bad.status_code, bad.json()["type"]) == (422, "out-of-window")


@pytest.mark.parametrize(
    "point",
    [
        {"t": "2026-11-21T14:00:00", "lat": 1, "lon": 1},
        {"t": "2026-11-21T14:00:00Z", "lat": 91, "lon": 1},
        {"t": "2026-11-21T14:00:00Z", "lat": 1, "lon": -181},
        {"t": "not-a-date", "lat": 1, "lon": 1},
    ],
)
def test_invalid_point_is_422(
    client: TestClient, headers: Headers, start_run: StartRun, point: dict[str, Any]
) -> None:
    run = start_run()
    response = _post_points(client, headers, run["id"], [point])
    assert (response.status_code, response.json()["type"]) == (422, "validation-error")


def test_point_count_limits_422(client: TestClient, headers: Headers, start_run: StartRun) -> None:
    run = start_run()
    point = {"t": "2026-11-21T14:00:00Z", "lat": 1, "lon": 1}
    assert _post_points(client, headers, run["id"], []).status_code == 422
    assert _post_points(client, headers, run["id"], [point] * 5001).status_code == 422


def test_per_run_point_cap(
    client: TestClient, headers: Headers, db: Session, start_run: StartRun
) -> None:
    run = start_run()
    stored = _stored(db, run["id"])
    base = TRACK_START
    stored.points = [
        {"t": (base + timedelta(seconds=i)).isoformat(), "lat": 1.0, "lon": 1.0}
        for i in range(50000)
    ]
    db.flush()
    over = base + timedelta(seconds=50000)
    bad = _post_points(client, headers, run["id"], [{"t": over.isoformat(), "lat": 1, "lon": 1}])
    assert (bad.status_code, bad.json()["type"]) == (422, "too-many-points")
    resend = _post_points(client, headers, run["id"], [{"t": base.isoformat(), "lat": 1, "lon": 1}])
    assert (resend.status_code, resend.json()) == (200, {"accepted": 0})


def test_offset_timestamps_are_stored_as_utc(
    client: TestClient, headers: Headers, db: Session, start_run: StartRun
) -> None:
    run = start_run()
    point = {"t": "2026-11-21T15:00:00+01:00", "lat": 1, "lon": 2}
    assert _post_points(client, headers, run["id"], [point]).status_code == 200
    assert _stored(db, run["id"]).points == [
        {"t": "2026-11-21T14:00:00+00:00", "lat": 1.0, "lon": 2.0}
    ]


def test_good_track_with_selfies_is_ranked(
    client: TestClient, headers: Headers, db: Session, start_run: StartRun
) -> None:
    run = start_run()
    _both_selfies(db, run["id"])
    assert _post_points(client, headers, run["id"], _track("good_5k")).status_code == 200

    response = _finish(client, headers, run["id"])

    assert response.status_code == 200, response.text
    out = response.json()
    assert (out["status"], out["flags"]) == ("ranked", [])
    assert abs(out["distance_m"] - 5050) <= 5050 * 0.02
    assert out["elapsed_s"] == 2024
    stored = _stored(db, run["id"])
    assert (stored.status, stored.finished_at) == ("ranked", RUN_END)
    assert (stored.distance_m, stored.elapsed_s) == (out["distance_m"], out["elapsed_s"])


def test_too_fast_track_is_flagged(
    client: TestClient, headers: Headers, db: Session, start_run: StartRun
) -> None:
    run = start_run()
    _both_selfies(db, run["id"])
    _post_points(client, headers, run["id"], _track("too_fast"))
    out = _finish(client, headers, run["id"]).json()
    assert (out["status"], out["flags"]) == ("flagged", ["too_fast"])


def test_missing_finish_selfie_is_flagged(
    client: TestClient, headers: Headers, db: Session, start_run: StartRun
) -> None:
    run = start_run()
    _selfie(db, run["id"], "start", RUN_START + timedelta(seconds=30))
    _post_points(client, headers, run["id"], _track("good_5k"))
    out = _finish(client, headers, run["id"]).json()
    assert (out["status"], out["flags"]) == ("flagged", ["missing-selfie"])


def test_selfie_outside_run_or_time_does_not_count(
    client: TestClient, headers: Headers, db: Session, start_run: StartRun
) -> None:
    run = start_run()
    _selfie(db, run["id"], "start", RUN_START - timedelta(minutes=5))  # before the run began
    _selfie(db, run["id"], "finish", WINDOW_END + timedelta(hours=2, seconds=1))  # too late
    _post_points(client, headers, run["id"], _track("good_5k"))
    out = _finish(client, headers, run["id"]).json()
    assert (out["status"], out["flags"]) == ("flagged", ["missing-selfie"])


def test_empty_run_flags_track_problems(
    client: TestClient, headers: Headers, db: Session, start_run: StartRun
) -> None:
    run = start_run()
    _both_selfies(db, run["id"])
    out = _finish(client, headers, run["id"]).json()
    assert out["status"] == "flagged"
    assert out["flags"] == ["too_few_points", "too_short"]
    assert (out["distance_m"], out["elapsed_s"]) == (0, 0)


def test_closed_run_rejects_points_and_finish(
    client: TestClient, headers: Headers, db: Session, start_run: StartRun
) -> None:
    run = start_run()
    _both_selfies(db, run["id"])
    _post_points(client, headers, run["id"], _track("good_5k"))
    assert _finish(client, headers, run["id"]).status_code == 200

    points = _post_points(client, headers, run["id"], _track("good_5k")[:5])
    again = _finish(client, headers, run["id"])
    assert [(r.status_code, r.json()["type"]) for r in (points, again)] == [(409, "run-closed")] * 2


def test_other_sandbox_run_is_404(client: TestClient, start_run: StartRun) -> None:
    run = start_run()
    other = auth_headers(client)
    points = _post_points(client, other, run["id"], _track("good_5k")[:5])
    finish = client.post(f"/api/v1/runs/{run['id']}/finish", headers=other)
    unknown = client.post(f"/api/v1/runs/{uuid.uuid4()}/finish", headers=other)
    assert [(r.status_code, r.json()["type"]) for r in (points, finish, unknown)] == [
        (404, "not-found")
    ] * 3


def test_requires_token(client: TestClient, race: Race) -> None:
    body = {"dog_id": str(uuid.uuid4())}
    assert client.get(RACES).status_code == 401
    assert client.post(f"{RACES}/{SLUG}/runs", json=body).status_code == 401
