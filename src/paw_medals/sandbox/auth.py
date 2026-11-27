"""Session tokens and the per-request sandbox dependencies."""

import uuid
from datetime import UTC, datetime

import jwt
from fastapi import Depends, Header
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from paw_medals.db import get_db
from paw_medals.models import Sandbox
from paw_medals.problems import ProblemError
from paw_medals.settings import Settings, get_settings

MAX_WRITES_PER_SANDBOX = 500
ALGORITHM = "HS256"


def get_now() -> datetime:
    """Injectable clock; tests override this dependency."""
    return datetime.now(UTC)


def issue_token(sandbox_id: uuid.UUID, expires_at: datetime, secret: str | None = None) -> str:
    key = secret if secret is not None else get_settings().jwt_secret
    return jwt.encode({"sbx": str(sandbox_id), "exp": expires_at}, key, algorithm=ALGORITHM)


def _invalid() -> ProblemError:
    return ProblemError(401, "invalid-token", "Invalid token", "Missing or invalid session token.")


def _expired() -> ProblemError:
    return ProblemError(
        401, "session-expired", "Session expired", "This demo session has expired. Start a new one."
    )


def current_sandbox(
    authorization: str = Header(default=""),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    now: datetime = Depends(get_now),
) -> Sandbox:
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise _invalid()
    try:
        # exp is checked below against the injectable clock, not the wall clock.
        claims = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[ALGORITHM],
            options={"verify_exp": False, "require": ["sbx", "exp"]},
        )
        sandbox_id = uuid.UUID(claims["sbx"])
        exp = datetime.fromtimestamp(claims["exp"], UTC)
    except (jwt.PyJWTError, ValueError, TypeError, AttributeError, OverflowError):
        raise _invalid() from None
    if exp <= now:
        raise _expired()
    sandbox = db.scalars(
        select(Sandbox).where(Sandbox.id == sandbox_id).execution_options(populate_existing=True)
    ).first()
    if sandbox is None or sandbox.expires_at <= now:
        raise _expired()
    return sandbox


def count_write(sandbox: Sandbox = Depends(current_sandbox), db: Session = Depends(get_db)) -> None:
    """Atomically count one write; over the cap the request is refused (and rolled back)."""
    count = db.execute(
        update(Sandbox)
        .where(Sandbox.id == sandbox.id)
        .values(write_count=Sandbox.write_count + 1)
        .returning(Sandbox.write_count)
    ).scalar_one()
    db.refresh(sandbox)
    if count > MAX_WRITES_PER_SANDBOX:
        raise ProblemError(
            429,
            "sandbox-limit",
            "Write limit reached",
            f"This demo session allows {MAX_WRITES_PER_SANDBOX} changes.",
        )
