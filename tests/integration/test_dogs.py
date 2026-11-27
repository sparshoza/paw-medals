import uuid
from datetime import timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from paw_medals.models import Sandbox
from tests.integration.conftest import NOW, auth_headers, dog_body

pytestmark = pytest.mark.integration


def test_create_dog_returns_division_and_senior(client: TestClient) -> None:
    response = client.post("/api/v1/dogs", json=dog_body(), headers=auth_headers(client))

    assert response.status_code == 201, response.text
    out = response.json()
    assert set(out) == {"id", "name", "breed", "weight_lb", "birthdate", "division", "senior"}
    assert (out["division"], out["senior"], out["breed"]) == ("medium", False, "Beagle")
    assert uuid.UUID(out["id"])


def test_senior_computed_for_today(client: TestClient) -> None:
    old = (NOW.date() - timedelta(days=366 * 9)).isoformat()
    response = client.post(
        "/api/v1/dogs", json=dog_body(birthdate=old), headers=auth_headers(client)
    )
    assert response.json()["senior"] is True


def test_breed_stored_canonical_case(client: TestClient) -> None:
    response = client.post(
        "/api/v1/dogs", json=dog_body(breed="beagle"), headers=auth_headers(client)
    )
    assert response.status_code == 201
    assert response.json()["breed"] == "Beagle"


@pytest.mark.parametrize(
    "over",
    [
        {"breed": "Not A Breed"},
        {"birthdate": (NOW.date() + timedelta(days=1)).isoformat()},
        {"birthdate": "1995-12-31"},
        {"weight_lb": 0},
        {"weight_lb": 251},
        {"weight_lb": "NaN"},
        {"weight_lb": "Infinity"},
    ],
)
def test_create_validation_422(client: TestClient, over: dict[str, Any]) -> None:
    response = client.post("/api/v1/dogs", json=dog_body(**over), headers=auth_headers(client))
    assert response.status_code == 422


def test_nan_weight_raw_json_422(client: TestClient) -> None:
    raw = '{"name":"A","breed":"Beagle","weight_lb":NaN,"birthdate":"2020-01-01"}'
    response = client.post(
        "/api/v1/dogs", content=raw,
        headers={**auth_headers(client), "Content-Type": "application/json"},
    )  # fmt: skip
    assert response.status_code == 422


def test_birthdate_boundaries_accepted(client: TestClient) -> None:
    headers = auth_headers(client)
    for value in ("1996-01-01", NOW.date().isoformat()):
        response = client.post("/api/v1/dogs", json=dog_body(birthdate=value), headers=headers)
        assert response.status_code == 201, response.text


def test_list_only_own_dogs(client: TestClient) -> None:
    mine = auth_headers(client)
    other = auth_headers(client)
    client.post("/api/v1/dogs", json=dog_body(name="Mine"), headers=mine)
    client.post("/api/v1/dogs", json=dog_body(name="Theirs"), headers=other)

    names = [d["name"] for d in client.get("/api/v1/dogs", headers=mine).json()]
    assert "Mine" in names and "Theirs" not in names


def test_patch_weight_changes_division(client: TestClient) -> None:
    headers = auth_headers(client)
    dog = client.post("/api/v1/dogs", json=dog_body(), headers=headers).json()

    response = client.patch(f"/api/v1/dogs/{dog['id']}", json={"weight_lb": 9}, headers=headers)

    assert response.status_code == 200, response.text
    assert response.json()["division"] == "toy"
    assert response.json()["name"] == "Biscuit"


def test_patch_validates(client: TestClient) -> None:
    headers = auth_headers(client)
    dog = client.post("/api/v1/dogs", json=dog_body(), headers=headers).json()
    url = f"/api/v1/dogs/{dog['id']}"
    assert client.patch(url, json={"breed": "Nope"}, headers=headers).status_code == 422
    assert client.patch(url, json={"weight_lb": 999}, headers=headers).status_code == 422
    ok = client.patch(url, json={"breed": "poodle", "name": "Z"}, headers=headers)
    assert ok.status_code == 200 and ok.json()["breed"] == "Poodle"


def test_other_sandbox_dog_is_404(client: TestClient) -> None:
    mine = auth_headers(client)
    other = auth_headers(client)
    dog = client.post("/api/v1/dogs", json=dog_body(), headers=other).json()

    response = client.patch(f"/api/v1/dogs/{dog['id']}", json={"name": "X"}, headers=mine)

    assert response.status_code == 404
    assert response.json()["type"] == "not-found"


def test_unknown_dog_id_is_404(client: TestClient) -> None:
    response = client.patch(
        f"/api/v1/dogs/{uuid.uuid4()}", json={"name": "X"}, headers=auth_headers(client)
    )
    assert response.status_code == 404


def test_requires_token(client: TestClient) -> None:
    assert client.get("/api/v1/dogs").status_code == 401
    assert client.post("/api/v1/dogs", json=dog_body()).status_code == 401


def test_writes_are_counted(client: TestClient, db: Session) -> None:
    headers = auth_headers(client)
    dog = client.post("/api/v1/dogs", json=dog_body(), headers=headers).json()
    client.patch(f"/api/v1/dogs/{dog['id']}", json={"name": "Y"}, headers=headers)
    assert db.scalars(select(Sandbox)).one().write_count == 2
