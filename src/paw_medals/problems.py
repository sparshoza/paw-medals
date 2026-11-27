"""RFC 9457 problem details for error responses."""

from fastapi import Request
from fastapi.responses import JSONResponse

MEDIA_TYPE = "application/problem+json"


def problem(status: int, type_: str, title: str, detail: str) -> JSONResponse:
    body = {"type": type_, "title": title, "status": status, "detail": detail}
    return JSONResponse(body, status_code=status, media_type=MEDIA_TYPE)


class ProblemError(Exception):
    """Raise from anywhere (dependencies included) to return a problem response."""

    def __init__(self, status: int, type_: str, title: str, detail: str) -> None:
        super().__init__(detail)
        self.status = status
        self.type_ = type_
        self.title = title
        self.detail = detail


def problem_error_handler(_: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, ProblemError):
        raise exc
    return problem(exc.status, exc.type_, exc.title, exc.detail)
