"""Sandbox lifecycle: creation, persona copy, rate limit, purge."""

import hashlib
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from paw_medals.models import Challenge, Dog, Enrollment, Sandbox, Walk
from paw_medals.problems import ProblemError

MAX_SESSIONS_PER_CLIENT_PER_HOUR = 20

# Seed enrollments and walks need a sandbox_id, so they cannot live as NULL-sandbox rows the
# way the persona dog does. They are a code template applied when a session is created.
PERSONA_CHALLENGE_SLUG = "miles-100"
# (days before today, distance in metres): 62.4 miles (100423 m), each day under the 10-mile cap
PERSONA_WALKS: tuple[tuple[int, int], ...] = (
    (14, 6800), (13, 7400), (12, 7100), (11, 8200), (10, 6900), (9, 7600), (8, 7300),
    (7, 6700), (6, 7900), (5, 7000), (4, 7500), (3, 6600), (2, 7223), (1, 6200),
)  # fmt: skip


def hash_client(ip: str, salt: str) -> str:
    return hashlib.sha256(f"{salt}:{ip}".encode()).hexdigest()


def enforce_rate_limit(db: Session, client_hash: str, now: datetime) -> None:
    recent = db.scalar(
        select(func.count())
        .select_from(Sandbox)
        .where(Sandbox.client_hash == client_hash, Sandbox.created_at > now - timedelta(hours=1))
    )
    if (recent or 0) >= MAX_SESSIONS_PER_CLIENT_PER_HOUR:
        raise ProblemError(
            429, "rate-limited", "Too many sessions", "Too many demo sessions from this client."
        )


@dataclass(frozen=True)
class NewSession:
    sandbox: Sandbox
    persona_dog_id: uuid.UUID | None
    persona_enrollment_id: uuid.UUID | None


def _copy_persona(
    db: Session, sandbox: Sandbox, now: datetime
) -> tuple[uuid.UUID | None, uuid.UUID | None]:
    """Copy the persona dog, its enrollment and walks; return (dog id, enrollment id)."""
    persona = db.scalars(
        select(Dog)
        .where(Dog.is_demo_persona.is_(True), Dog.sandbox_id.is_(None))
        .order_by(Dog.created_at, Dog.id)
        .limit(1)
    ).first()
    if persona is None:
        return None, None
    dog = Dog(
        sandbox_id=sandbox.id,
        name=persona.name,
        breed=persona.breed,
        weight_lb=persona.weight_lb,
        birthdate=persona.birthdate,
        is_demo_persona=False,
    )
    db.add(dog)
    db.flush()
    challenge = db.scalars(
        select(Challenge).where(Challenge.slug == PERSONA_CHALLENGE_SLUG)
    ).first()
    enrollment: Enrollment | None = None
    if challenge is not None:
        # Backdated so the template walks count toward progress.
        started = now - timedelta(days=max(days for days, _ in PERSONA_WALKS) + 1)
        enrollment = Enrollment(
            sandbox_id=sandbox.id, dog_id=dog.id, challenge_id=challenge.id, created_at=started
        )
        db.add(enrollment)
    for days_ago, metres in PERSONA_WALKS:
        db.add(
            Walk(
                sandbox_id=sandbox.id,
                dog_id=dog.id,
                source="manual",
                distance_m=metres,
                credited_m=metres,
                walked_on=(now - timedelta(days=days_ago)).astimezone(UTC).date(),
                flagged=False,
            )
        )
    db.flush()
    return dog.id, enrollment.id if enrollment else None


def create_session(db: Session, *, now: datetime, ttl_hours: int, client_hash: str) -> NewSession:
    enforce_rate_limit(db, client_hash, now)
    sandbox = Sandbox(
        created_at=now,
        expires_at=now + timedelta(hours=ttl_hours),
        write_count=0,
        client_hash=client_hash,
    )
    db.add(sandbox)
    db.flush()
    dog_id, enrollment_id = _copy_persona(db, sandbox, now)
    return NewSession(sandbox, dog_id, enrollment_id)


def purge_expired(db: Session, now: datetime) -> int:
    """Bulk delete; the database cascades remove every row the sandbox owns."""
    result = db.execute(delete(Sandbox).where(Sandbox.expires_at <= now))
    return int(result.rowcount)  # type: ignore[attr-defined]
