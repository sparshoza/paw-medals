"""Framework errors come back as problem documents, never HTML or stack traces."""

from fastapi.testclient import TestClient

from paw_medals.main import create_app
from paw_medals.problems import MEDIA_TYPE


def test_unknown_route_is_a_problem() -> None:
    response = TestClient(create_app()).get("/api/v1/nope")
    assert response.status_code == 404
    assert response.headers["content-type"] == MEDIA_TYPE
    assert response.json() == {
        "type": "not-found",
        "title": "Not found",
        "status": 404,
        "detail": "No such route.",
    }


def test_wrong_method_is_a_problem_and_keeps_allow() -> None:
    response = TestClient(create_app()).delete("/api/v1/health")
    assert response.status_code == 405
    assert response.headers["content-type"] == MEDIA_TYPE
    assert response.headers["allow"] == "GET"
    body = response.json()
    assert (body["type"], body["status"]) == ("method-not-allowed", 405)


def test_unhandled_error_is_a_problem_without_internals() -> None:
    app = create_app()

    @app.get("/api/v1/_boom")
    def boom() -> None:
        raise RuntimeError("secret table name and stack")

    response = TestClient(app, raise_server_exceptions=False).get("/api/v1/_boom")
    assert response.status_code == 500
    assert response.headers["content-type"] == MEDIA_TYPE
    assert response.json()["type"] == "internal-error"
    assert "secret" not in response.text
