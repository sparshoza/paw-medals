"""FastAPI application factory."""

from collections.abc import Sequence

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from paw_medals.problems import (
    ProblemError,
    http_error_handler,
    problem,
    problem_error_handler,
    unhandled_error_handler,
)
from paw_medals.routes import (
    admin,
    challenges,
    dogs,
    leaderboards,
    races,
    rewards,
    selfies,
    sessions,
)
from paw_medals.settings import CorsSettings


def validation_error_handler(_: Request, exc: Exception) -> JSONResponse:
    """422 as a problem document; never echoes input (a NaN would not even serialize)."""
    if not isinstance(exc, RequestValidationError):
        raise exc
    parts = []
    for err in exc.errors():
        where = ".".join(str(p) for p in err["loc"][1:]) or "body"
        parts.append(f"{where}: {err['msg']}")
    return problem(422, "validation-error", "Invalid request", "; ".join(parts))


def create_app(cors_origins: Sequence[str] | None = None) -> FastAPI:
    origins = list(CorsSettings().cors_origins if cors_origins is None else cors_origins)
    application = FastAPI(title="Paw Medals", version="0.1.0")
    if origins:
        application.add_middleware(
            CORSMiddleware,
            allow_origins=origins,
            allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
            allow_headers=["Authorization", "Content-Type"],
        )
    application.add_exception_handler(ProblemError, problem_error_handler)
    application.add_exception_handler(RequestValidationError, validation_error_handler)
    application.add_exception_handler(StarletteHTTPException, http_error_handler)
    application.add_exception_handler(Exception, unhandled_error_handler)
    application.middleware("http")(selfies.reject_oversized_upload)
    application.include_router(sessions.router, prefix="/api/v1")
    application.include_router(dogs.router, prefix="/api/v1")
    application.include_router(challenges.router, prefix="/api/v1")
    application.include_router(races.router, prefix="/api/v1")
    application.include_router(leaderboards.router, prefix="/api/v1")
    application.include_router(selfies.router, prefix="/api/v1")
    application.include_router(rewards.router, prefix="/api/v1")
    application.include_router(admin.router, prefix="/api/v1")

    @application.get("/api/v1/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return application


app = create_app()
