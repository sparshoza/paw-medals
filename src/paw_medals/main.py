"""FastAPI application factory."""

from fastapi import FastAPI

from paw_medals.problems import ProblemError, problem_error_handler
from paw_medals.routes import sessions


def create_app() -> FastAPI:
    application = FastAPI(title="Paw Medals", version="0.1.0")
    application.add_exception_handler(ProblemError, problem_error_handler)
    application.include_router(sessions.router, prefix="/api/v1")

    @application.get("/api/v1/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return application


app = create_app()
