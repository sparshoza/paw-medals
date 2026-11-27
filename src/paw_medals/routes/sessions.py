"""POST /sessions: start a private demo sandbox."""

from datetime import datetime

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from paw_medals.db import get_db
from paw_medals.sandbox.auth import get_now, issue_token
from paw_medals.sandbox.service import create_session, hash_client
from paw_medals.settings import Settings, get_settings

router = APIRouter(tags=["sessions"])


class SessionOut(BaseModel):
    token: str
    expires_at: str
    persona_dog_id: str | None
    persona_enrollment_id: str | None


def client_ip(request: Request, settings: Settings) -> str:
    """The configured proxy header (first hop for a list) if present, else the socket peer."""
    if settings.client_ip_header:
        value = request.headers.get(settings.client_ip_header, "").split(",")[0].strip()
        if value:
            return value
    return request.client.host if request.client else "unknown"


@router.post("/sessions", status_code=201)
def post_session(
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    now: datetime = Depends(get_now),
) -> SessionOut:
    ip = client_ip(request, settings)
    created = create_session(
        db,
        now=now,
        ttl_hours=settings.sandbox_ttl_hours,
        client_hash=hash_client(ip, settings.client_hash_salt),
    )
    sandbox = created.sandbox
    persona = created.persona_dog_id
    enrollment = created.persona_enrollment_id
    return SessionOut(
        token=issue_token(sandbox.id, sandbox.expires_at, settings.jwt_secret),
        expires_at=sandbox.expires_at.isoformat(),
        persona_dog_id=str(persona) if persona else None,
        persona_enrollment_id=str(enrollment) if enrollment else None,
    )
