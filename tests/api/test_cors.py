"""CORS allow-list: opt-in, for local web development only."""

import pytest
from fastapi.testclient import TestClient

from paw_medals.main import create_app

ORIGIN = "http://localhost:8081"
PREFLIGHT = {
    "Access-Control-Request-Method": "PATCH",
    "Access-Control-Request-Headers": "authorization,content-type",
}


def preflight(client: TestClient, origin: str) -> dict[str, str]:
    response = client.options("/api/v1/dogs", headers={"Origin": origin, **PREFLIGHT})
    return {"status": str(response.status_code), **response.headers}


def test_preflight_from_allowed_origin_passes() -> None:
    result = preflight(TestClient(create_app([ORIGIN])), ORIGIN)
    assert result["status"] == "200"
    assert result["access-control-allow-origin"] == ORIGIN


def test_other_origin_gets_no_allow_header() -> None:
    result = preflight(TestClient(create_app([ORIGIN])), "http://evil.test")
    assert "access-control-allow-origin" not in result


def test_default_has_no_cors() -> None:
    client = TestClient(create_app([]))
    response = client.get("/api/v1/health", headers={"Origin": ORIGIN})
    assert "access-control-allow-origin" not in response.headers


def test_empty_env_value_means_no_cors(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CORS_ORIGINS", "")
    result = preflight(TestClient(create_app()), ORIGIN)
    assert "access-control-allow-origin" not in result
