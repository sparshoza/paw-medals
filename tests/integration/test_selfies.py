import uuid
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from paw_medals.models import Challenge, Enrollment, Race, Selfie
from paw_medals.sandbox.auth import get_now
from paw_medals.storage.blobs import MemoryBlobStore
from tests.integration.conftest import NOW, auth_headers, dog_body

pytestmark = pytest.mark.integration

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64
WINDOW_END = NOW + timedelta(hours=6)  # late uploads stay inside the 24h sandbox
SLUG = "dog-5k-test"
Headers = dict[str, str]


def _set_clock(client: TestClient, moment: datetime) -> None:
    client.app.dependency_overrides[get_now] = lambda: moment  # type: ignore[attr-defined]


@pytest.fixture
def headers(client: TestClient) -> Headers:
    return auth_headers(client)


@pytest.fixture
def run_id(client: TestClient, db: Session, headers: Headers) -> str:
    db.add(
        Race(
            slug=SLUG,
            title="Test 5K",
            distance_m=5000,
            window_start=NOW - timedelta(days=1),
            window_end=WINDOW_END,
            medal_name="Test Medal",
        )
    )
    db.flush()
    dog = client.post("/api/v1/dogs", json=dog_body(), headers=headers).json()
    response = client.post(
        f"/api/v1/races/{SLUG}/runs", json={"dog_id": dog["id"]}, headers=headers
    )
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


def _upload(
    client: TestClient,
    headers: Headers,
    run_id: str,
    data: bytes = PNG,
    content_type: str = "image/png",
    kind: str = "start",
) -> Any:
    return client.post(
        f"/api/v1/runs/{run_id}/selfies?kind={kind}",
        files={"file": ("me.png", data, content_type)},
        headers=headers,
    )


def _demo(client: TestClient, headers: Headers, kind: str, body: dict[str, str]) -> Any:
    return client.post(f"/api/v1/demo/selfies?kind={kind}", json=body, headers=headers)


def test_selfie_upload_stores_blob_and_row(
    client: TestClient, db: Session, headers: Headers, run_id: str, blobs: MemoryBlobStore
) -> None:
    response = _upload(client, headers, run_id)

    assert response.status_code == 201, response.text
    body = response.json()
    assert set(body) == {"selfie_id", "taken_at"}
    selfie = db.get(Selfie, uuid.UUID(body["selfie_id"]))
    assert selfie is not None and selfie.kind == "start"
    assert selfie.taken_at == NOW
    assert selfie.storage_key == f"selfies/{selfie.sandbox_id}/{selfie.id}.png"
    assert blobs.get(selfie.storage_key) == PNG


def test_jpeg_is_accepted(client: TestClient, headers: Headers, run_id: str) -> None:
    response = _upload(client, headers, run_id, JPEG, "image/jpeg", kind="finish")
    assert response.status_code == 201, response.text


def test_selfie_rejected_outside_session(client: TestClient, headers: Headers, run_id: str) -> None:
    _set_clock(client, WINDOW_END + timedelta(hours=2, minutes=1))
    late = _upload(client, headers, run_id)
    assert late.status_code == 409
    assert late.json()["type"] == "no-active-session"

    _set_clock(client, NOW - timedelta(minutes=1))
    early = _upload(client, headers, run_id)
    assert early.status_code == 409
    assert early.json()["type"] == "no-active-session"


def test_selfie_rejected_on_closed_run(client: TestClient, headers: Headers, run_id: str) -> None:
    assert client.post(f"/api/v1/runs/{run_id}/finish", headers=headers).status_code == 200
    response = _upload(client, headers, run_id)
    assert response.status_code == 409
    assert response.json()["type"] == "no-active-session"


def test_selfie_for_unknown_run_is_404(client: TestClient, headers: Headers) -> None:
    assert _upload(client, headers, str(uuid.uuid4())).status_code == 404


def test_selfie_too_large_rejected(client: TestClient, headers: Headers, run_id: str) -> None:
    response = _upload(client, headers, run_id, PNG + b"\x00" * (2 * 1024 * 1024))
    assert response.status_code == 413
    assert response.json()["type"] == "too-large"


def test_wrong_magic_bytes_rejected(client: TestClient, headers: Headers, run_id: str) -> None:
    response = _upload(client, headers, run_id, b"GIF89a" + b"\x00" * 64, "image/png")
    assert response.status_code == 415
    assert response.json()["type"] == "unsupported-media"


def test_wrong_content_type_rejected(client: TestClient, headers: Headers, run_id: str) -> None:
    response = _upload(client, headers, run_id, PNG, "text/plain")
    assert response.status_code == 415


def test_invalid_kind_is_422(client: TestClient, headers: Headers, run_id: str) -> None:
    assert _upload(client, headers, run_id, kind="middle").status_code == 422


def _enroll(client: TestClient, db: Session, headers: Headers) -> str:
    db.add(Challenge(slug="miles-test", title="Test", goal_m=1000))
    db.flush()
    dog = client.post("/api/v1/dogs", json=dog_body(name="Rex"), headers=headers).json()
    response = client.post(
        "/api/v1/challenges/miles-test/enroll", json={"dog_id": dog["id"]}, headers=headers
    )
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


def test_enrollment_selfie_is_a_finish_selfie(
    client: TestClient, db: Session, headers: Headers
) -> None:
    enrollment_id = _enroll(client, db, headers)
    response = client.post(
        f"/api/v1/enrollments/{enrollment_id}/selfies",
        files={"file": ("me.jpg", JPEG, "image/jpeg")},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    selfie = db.get(Selfie, uuid.UUID(response.json()["selfie_id"]))
    assert selfie is not None
    assert (selfie.kind, str(selfie.enrollment_id)) == ("finish", enrollment_id)
    assert selfie.storage_key.endswith(".jpg")


def test_enrollment_selfie_after_finish_is_409(
    client: TestClient, db: Session, headers: Headers
) -> None:
    enrollment_id = _enroll(client, db, headers)
    enrollment = db.get(Enrollment, uuid.UUID(enrollment_id))
    assert enrollment is not None
    enrollment.finished_at = NOW
    db.flush()
    response = client.post(
        f"/api/v1/enrollments/{enrollment_id}/selfies",
        files={"file": ("me.png", PNG, "image/png")},
        headers=headers,
    )
    assert response.status_code == 409
    assert response.json()["type"] == "no-active-session"


def test_demo_selfie_uses_canned_image(
    client: TestClient, db: Session, headers: Headers, run_id: str, blobs: MemoryBlobStore
) -> None:
    response = _demo(client, headers, "start", {"run_id": run_id})

    assert response.status_code == 201, response.text
    selfie = db.get(Selfie, uuid.UUID(response.json()["selfie_id"]))
    assert selfie is not None and selfie.kind == "start"
    assert selfie.storage_key.startswith("seed/selfies/")
    canned = Path(__file__).resolve().parents[2] / "src/paw_medals/seed/selfies"
    assert blobs.get(selfie.storage_key) in {p.read_bytes() for p in canned.glob("*.png")}


def test_demo_selfies_for_both_kinds_attach_to_the_run(
    client: TestClient, db: Session, headers: Headers, run_id: str
) -> None:
    for kind in ("start", "finish"):
        assert _demo(client, headers, kind, {"run_id": run_id}).status_code == 201
    kinds = set(db.scalars(select(Selfie.kind).where(Selfie.run_id == uuid.UUID(run_id))))
    assert kinds == {"start", "finish"}


def test_demo_selfie_follows_session_rules(
    client: TestClient, headers: Headers, run_id: str
) -> None:
    _set_clock(client, WINDOW_END + timedelta(hours=3))
    response = _demo(client, headers, "finish", {"run_id": run_id})
    assert response.status_code == 409
    assert response.json()["type"] == "no-active-session"


def test_demo_selfie_needs_exactly_one_target(client: TestClient, headers: Headers) -> None:
    both = {"run_id": str(uuid.uuid4()), "enrollment_id": str(uuid.uuid4())}
    for body in ({}, both):
        assert _demo(client, headers, "start", body).status_code == 422
