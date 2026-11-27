"""RFC 9457 problem details for error responses."""

import logging
from collections.abc import Mapping

from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger(__name__)

MEDIA_TYPE = "application/problem+json"


def problem(
    status: int,
    type_: str,
    title: str,
    detail: str,
    headers: Mapping[str, str] | None = None,
) -> JSONResponse:
    body = {"type": type_, "title": title, "status": status, "detail": detail}
    return JSONResponse(body, status_code=status, media_type=MEDIA_TYPE, headers=headers)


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


# Framework errors (unknown route, wrong method, ...) by status: (type, title, detail).
_HTTP_PROBLEMS: dict[int, tuple[str, str, str]] = {
    404: ("not-found", "Not found", "No such route."),
    405: ("method-not-allowed", "Method not allowed", "This route does not accept that method."),
}


def http_error_handler(_: Request, exc: Exception) -> JSONResponse:
    """Starlette's own HTTP errors as problems; the detail is ours, not the framework's."""
    if not isinstance(exc, StarletteHTTPException):
        raise exc
    type_, title, detail = _HTTP_PROBLEMS.get(
        exc.status_code, ("http-error", "Request failed", "The request could not be served.")
    )
    return problem(exc.status_code, type_, title, detail, headers=exc.headers)


def unhandled_error_handler(request: Request, exc: Exception) -> JSONResponse:
    """Last resort 500: log the error, tell the client nothing about it."""
    logger.error("unhandled error on %s %s", request.method, request.url.path, exc_info=exc)
    return problem(
        500, "internal-error", "Internal error", "Something went wrong. Try again later."
    )
