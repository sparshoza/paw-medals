"""FastAPI application factory."""

from fastapi import FastAPI


def create_app() -> FastAPI:
    application = FastAPI(title="Paw Medals", version="0.1.0")

    @application.get("/api/v1/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return application


app = create_app()
