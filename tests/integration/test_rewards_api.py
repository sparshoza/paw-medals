import io
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy.orm import Session

from paw_medals.models import Challenge, Dog, Enrollment, Race, Run, Selfie
from paw_medals.storage.blobs import MemoryBlobStore
from tests.integration.conftest import NOW, auth_headers, dog_body

pytestmark = pytest.mark.integration

Headers = dict[str, str]


def _png() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (64, 48), "#C8402B").save(buf, format="PNG")
    return buf.getvalue()


def _size(content: bytes) -> tuple[int, int]:
    return Image.open(io.BytesIO(content)).size


@pytest.fixture
def headers(client: TestClient) -> Headers:
    return auth_headers(client)


def _enrollment(client: TestClient, db: Session, headers: Headers) -> Enrollment:
    db.add(Challenge(slug="miles-r", title="100 Mile Challenge", goal_m=160934))
    db.flush()
    dog = client.post("/api/v1/dogs", json=dog_body(name="Rex"), headers=headers).json()
    out = client.post(
        "/api/v1/challenges/miles-r/enroll", json={"dog_id": dog["id"]}, headers=headers
    )
    assert out.status_code == 201, out.text
    row = db.get(Enrollment, uuid.UUID(out.json()["id"]))
    assert row is not None
    return row


def _finish(db: Session, blobs: MemoryBlobStore, enrollment: Enrollment) -> None:
    selfie = Selfie(
        sandbox_id=enrollment.sandbox_id,
        enrollment_id=enrollment.id,
        kind="finish",
        storage_key="selfies/x/e.png",
        taken_at=NOW,
    )
    db.add(selfie)
    db.flush()
    blobs.put("selfies/x/e.png", _png(), "image/png")
    enrollment.finished_at = NOW
    enrollment.finish_selfie_id = selfie.id
    db.flush()


def test_reward_409_before_finish(client: TestClient, db: Session, headers: Headers) -> None:
    e = _enrollment(client, db, headers)
    for name in ("card", "print"):
        r = client.get(f"/api/v1/enrollments/{e.id}/reward/{name}.png", headers=headers)
        assert r.status_code == 409
        assert r.json()["type"] == "not-finished"


def test_reward_images_after_finish(
    client: TestClient, db: Session, headers: Headers, blobs: MemoryBlobStore
) -> None:
    e = _enrollment(client, db, headers)
    _finish(db, blobs, e)
    card = client.get(f"/api/v1/enrollments/{e.id}/reward/card.png", headers=headers)
    assert card.status_code == 200, card.text
    assert card.headers["content-type"] == "image/png"
    assert card.headers["cache-control"] == "private, max-age=300"
    assert _size(card.content) == (1200, 800)
    prn = client.get(f"/api/v1/enrollments/{e.id}/reward/print.png", headers=headers)
    assert prn.status_code == 200, prn.text
    assert prn.headers["content-type"] == "image/png"
    assert _size(prn.content) == (1200, 1500)


def test_reward_other_sandbox_and_unknown_404(
    client: TestClient, db: Session, headers: Headers, blobs: MemoryBlobStore
) -> None:
    e = _enrollment(client, db, headers)
    _finish(db, blobs, e)
    other = auth_headers(client)
    url = f"/api/v1/enrollments/{e.id}/reward/card.png"
    assert client.get(url, headers=other).status_code == 404
    unknown = f"/api/v1/enrollments/{uuid.uuid4()}/reward/card.png"
    assert client.get(unknown, headers=headers).status_code == 404


@pytest.fixture
def race(db: Session) -> Race:
    row = Race(
        slug="reward-5k",
        title="Reward 5K",
        distance_m=5000,
        window_start=NOW - timedelta(days=2),
        window_end=NOW + timedelta(days=2),
        medal_name="Marathon Medal",
    )
    db.add(row)
    db.flush()
    return row


def _run(
    db: Session,
    race: Race,
    sandbox_id: uuid.UUID | None,
    name: str,
    elapsed_s: int,
    *,
    status: str = "ranked",
    senior: bool = False,
) -> Run:
    dog = Dog(
        sandbox_id=sandbox_id,
        name=name,
        breed="Beagle",
        weight_lb=30,
        birthdate=datetime(2018, 1, 1, tzinfo=UTC).date(),
    )
    db.add(dog)
    db.flush()
    run = Run(
        sandbox_id=sandbox_id,
        race_id=race.id,
        dog_id=dog.id,
        division="medium",
        senior=senior,
        breed="Beagle",
        started_at=NOW - timedelta(hours=3),
        finished_at=NOW - timedelta(hours=2),
        points=[],
        elapsed_s=elapsed_s,
        status=status,
        flags=[],
    )
    db.add(run)
    db.flush()
    return run


def _sandbox_id(db: Session, headers: Headers, client: TestClient) -> uuid.UUID:
    dog = client.post("/api/v1/dogs", json=dog_body(), headers=headers).json()
    row = db.get(Dog, uuid.UUID(dog["id"]))
    assert row is not None and row.sandbox_id is not None
    return row.sandbox_id


def _finish_selfie(db: Session, blobs: MemoryBlobStore, run: Run) -> None:
    key = "selfies/x/r.png"
    db.add(
        Selfie(
            sandbox_id=run.sandbox_id, run_id=run.id, kind="finish", storage_key=key, taken_at=NOW
        )
    )
    db.flush()
    blobs.put(key, _png(), "image/png")


def test_podium_png_for_top_three(
    client: TestClient, db: Session, headers: Headers, race: Race
) -> None:
    sid = _sandbox_id(db, headers, client)
    run = _run(db, race, sid, "Mine", 1500)
    r = client.get(f"/api/v1/runs/{run.id}/podium.png", headers=headers)
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "image/png"
    assert r.headers["cache-control"] == "private, max-age=300"
    assert Image.open(io.BytesIO(r.content)).format == "PNG"


def test_podium_404_when_not_on_podium(
    client: TestClient, db: Session, headers: Headers, race: Race
) -> None:
    sid = _sandbox_id(db, headers, client)
    for i, name in enumerate(("A", "B", "C")):
        _run(db, race, None, name, 1000 + i)
    run = _run(db, race, sid, "Mine", 2000)
    assert client.get(f"/api/v1/runs/{run.id}/podium.png", headers=headers).status_code == 404


def test_podium_senior_board_counts(
    client: TestClient, db: Session, headers: Headers, race: Race
) -> None:
    sid = _sandbox_id(db, headers, client)
    for i, name in enumerate(("A", "B", "C")):
        _run(db, race, None, name, 1000 + i)
    run = _run(db, race, sid, "Mine", 2000, senior=True)
    assert client.get(f"/api/v1/runs/{run.id}/podium.png", headers=headers).status_code == 200


def test_podium_404_for_unranked_unknown_and_foreign(
    client: TestClient, db: Session, headers: Headers, race: Race
) -> None:
    sid = _sandbox_id(db, headers, client)
    flagged = _run(db, race, sid, "Flag", 1500, status="flagged")
    assert client.get(f"/api/v1/runs/{flagged.id}/podium.png", headers=headers).status_code == 404
    assert client.get(f"/api/v1/runs/{uuid.uuid4()}/podium.png", headers=headers).status_code == 404
    other = auth_headers(client)
    other_sid = _sandbox_id(db, other, client)
    theirs = _run(db, race, other_sid, "Theirs", 900)
    assert client.get(f"/api/v1/runs/{theirs.id}/podium.png", headers=headers).status_code == 404


def test_run_print_409_not_ranked(
    client: TestClient, db: Session, headers: Headers, race: Race
) -> None:
    sid = _sandbox_id(db, headers, client)
    run = _run(db, race, sid, "Flag", 1500, status="flagged")
    r = client.get(f"/api/v1/runs/{run.id}/print.png", headers=headers)
    assert r.status_code == 409
    assert r.json()["type"] == "not-ranked"


def test_run_print_200_when_ranked(
    client: TestClient, db: Session, headers: Headers, race: Race, blobs: MemoryBlobStore
) -> None:
    sid = _sandbox_id(db, headers, client)
    run = _run(db, race, sid, "Mine", 5000)
    _finish_selfie(db, blobs, run)
    r = client.get(f"/api/v1/runs/{run.id}/print.png", headers=headers)
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "image/png"
    assert r.headers["cache-control"] == "private, max-age=300"
    assert _size(r.content) == (1200, 1500)


def test_run_print_404_without_finish_selfie(
    client: TestClient, db: Session, headers: Headers, race: Race
) -> None:
    sid = _sandbox_id(db, headers, client)
    run = _run(db, race, sid, "Mine", 5000)
    assert client.get(f"/api/v1/runs/{run.id}/print.png", headers=headers).status_code == 404


def _assert_unavailable(r: Any) -> None:
    assert r.status_code == 404, r.text
    assert r.headers["content-type"] == "application/problem+json"
    assert r.json()["type"] == "reward-unavailable"


def test_reward_print_blob_missing_or_corrupt_is_404(
    client: TestClient, db: Session, headers: Headers, blobs: MemoryBlobStore
) -> None:
    e = _enrollment(client, db, headers)
    _finish(db, blobs, e)
    url = f"/api/v1/enrollments/{e.id}/reward/print.png"
    blobs.put("selfies/x/e.png", b"\x89PNG\r\n\x1a\nnot really", "image/png")
    _assert_unavailable(client.get(url, headers=headers))
    blobs._items.clear()
    _assert_unavailable(client.get(url, headers=headers))


def test_run_print_blob_missing_or_corrupt_is_404(
    client: TestClient, db: Session, headers: Headers, race: Race, blobs: MemoryBlobStore
) -> None:
    sid = _sandbox_id(db, headers, client)
    run = _run(db, race, sid, "Mine", 5000)
    _finish_selfie(db, blobs, run)
    url = f"/api/v1/runs/{run.id}/print.png"
    blobs.put("selfies/x/r.png", b"garbage", "image/png")
    _assert_unavailable(client.get(url, headers=headers))
    blobs._items.clear()
    _assert_unavailable(client.get(url, headers=headers))
