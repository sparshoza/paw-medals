"""Challenges, capped walk logging, enrollments and finishing."""

import uuid
from datetime import UTC, date, datetime, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from paw_medals.db import get_db
from paw_medals.domain.challenges import FLAG_SINGLE_MANUAL_M, credit_for, stamps_for
from paw_medals.models import Challenge, Dog, Enrollment, Sandbox, Selfie, Walk
from paw_medals.problems import ProblemError
from paw_medals.sandbox.auth import count_write, current_sandbox, get_now
from paw_medals.schemas.challenges import (
    ChallengeOut,
    EnrolledOut,
    EnrollIn,
    EnrollmentOut,
    EnrollmentSummary,
    FinishIn,
    WalkIn,
    WalkOut,
)

router = APIRouter(tags=["challenges"])


def _not_found(what: str) -> ProblemError:
    return ProblemError(404, "not-found", "Not found", f"No such {what}.")


# Dates are calendar days in UTC. Owners west of UTC can be a day behind (a walk on their
# evening before enrolling counts), and owners east of UTC up to 14 hours ahead (UTC+14).
EARLIEST_WALK_BEFORE_ENROLLMENT = timedelta(days=1)
LATEST_WALK_AHEAD = timedelta(hours=14)


def utc_date(moment: datetime) -> date:
    return moment.astimezone(UTC).date()


def _counts_from(enrollment: Enrollment) -> date:
    """First walk date that counts toward an enrollment."""
    return utc_date(enrollment.created_at) - EARLIEST_WALK_BEFORE_ENROLLMENT


def _progress_m(db: Session, enrollment: Enrollment) -> int:
    total = db.scalar(
        select(func.coalesce(func.sum(Walk.credited_m), 0)).where(
            Walk.dog_id == enrollment.dog_id,
            Walk.walked_on >= _counts_from(enrollment),
        )
    )
    return int(total or 0)


def challenge_of(db: Session, enrollment: Enrollment) -> Challenge:
    """The enrollment's challenge. A missing row is a broken invariant, never a goal of 0."""
    challenge = db.get(Challenge, enrollment.challenge_id)
    if challenge is None:
        raise LookupError(f"challenge {enrollment.challenge_id} of enrollment {enrollment.id}")
    return challenge


def _out(db: Session, enrollment: Enrollment, goal_m: int) -> EnrollmentOut:
    progress = _progress_m(db, enrollment)
    return EnrollmentOut(
        progress_m=progress,
        goal_m=goal_m,
        stamps_earned=min(stamps_for(progress), stamps_for(goal_m)),
        stamps_total=stamps_for(goal_m),
        finished_at=enrollment.finished_at,
    )


def own_enrollment(db: Session, sandbox: Sandbox, enrollment_id: uuid.UUID) -> Enrollment:
    enrollment = db.scalars(
        select(Enrollment).where(
            Enrollment.id == enrollment_id, Enrollment.sandbox_id == sandbox.id
        )
    ).first()
    if enrollment is None:
        raise _not_found("enrollment")
    return enrollment


def _own_dog(db: Session, sandbox: Sandbox, dog_id: uuid.UUID, *, lock: bool = False) -> Dog:
    query = select(Dog).where(Dog.id == dog_id, Dog.sandbox_id == sandbox.id)
    if lock:
        query = query.with_for_update()
    dog = db.scalars(query).first()
    if dog is None:
        raise _not_found("dog")
    return dog


@router.get("/challenges")
def list_challenges(
    _: Sandbox = Depends(current_sandbox), db: Session = Depends(get_db)
) -> list[ChallengeOut]:
    rows = db.scalars(select(Challenge).order_by(Challenge.goal_m, Challenge.slug))
    return [ChallengeOut(slug=c.slug, title=c.title, goal_m=c.goal_m) for c in rows]


@router.post("/challenges/{slug}/enroll", status_code=201)
def enroll(
    slug: str,
    body: EnrollIn,
    sandbox: Sandbox = Depends(current_sandbox),
    _: None = Depends(count_write),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> EnrolledOut:
    challenge = db.scalars(select(Challenge).where(Challenge.slug == slug)).first()
    if challenge is None:
        raise _not_found("challenge")
    dog = _own_dog(db, sandbox, body.dog_id)
    already = db.scalars(
        select(Enrollment.id).where(
            Enrollment.dog_id == dog.id, Enrollment.challenge_id == challenge.id
        )
    ).first()
    conflict = ProblemError(
        409, "already-enrolled", "Already enrolled", "This dog is already in that challenge."
    )
    if already is not None:
        raise conflict
    enrollment = Enrollment(
        sandbox_id=sandbox.id, dog_id=dog.id, challenge_id=challenge.id, created_at=now
    )
    db.add(enrollment)
    try:
        with db.begin_nested():
            db.flush()
    except IntegrityError:
        raise conflict from None
    base = _out(db, enrollment, challenge.goal_m)
    return EnrolledOut(
        **base.model_dump(), id=enrollment.id, dog_id=dog.id, challenge_slug=challenge.slug
    )


@router.post("/walks", status_code=201)
def log_walk(
    body: WalkIn,
    sandbox: Sandbox = Depends(current_sandbox),
    _: None = Depends(count_write),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> WalkOut:
    if body.walked_on > utc_date(now + LATEST_WALK_AHEAD):
        raise ProblemError(
            422, "validation-error", "Invalid walk date", "walked_on cannot be in the future."
        )
    # Locked so concurrent walks for one dog sum today's credit one at a time.
    dog = _own_dog(db, sandbox, body.dog_id, lock=True)
    already = db.scalar(
        select(func.coalesce(func.sum(Walk.credited_m), 0)).where(
            Walk.dog_id == dog.id, Walk.walked_on == body.walked_on
        )
    )
    credited = credit_for(body.distance_m, int(already or 0))
    flagged = body.source == "manual" and body.distance_m > FLAG_SINGLE_MANUAL_M
    db.add(
        Walk(
            sandbox_id=sandbox.id,
            dog_id=dog.id,
            source=body.source,
            distance_m=body.distance_m,
            credited_m=credited,
            walked_on=body.walked_on,
            flagged=flagged,
        )
    )
    db.flush()
    return WalkOut(credited_m=credited, flagged=flagged)


@router.get("/enrollments")
def list_enrollments(
    sandbox: Sandbox = Depends(current_sandbox), db: Session = Depends(get_db)
) -> list[EnrollmentSummary]:
    """The caller's enrollments, oldest first."""
    rows = db.scalars(
        select(Enrollment)
        .where(Enrollment.sandbox_id == sandbox.id)
        .order_by(Enrollment.created_at, Enrollment.id)
    ).all()
    out = []
    for enrollment in rows:
        challenge = challenge_of(db, enrollment)
        base = _out(db, enrollment, challenge.goal_m)
        out.append(
            EnrollmentSummary(
                **base.model_dump(),
                id=enrollment.id,
                dog_id=enrollment.dog_id,
                challenge_slug=challenge.slug,
                title=challenge.title,
            )
        )
    return out


@router.get("/enrollments/{enrollment_id}")
def get_enrollment(
    enrollment_id: uuid.UUID,
    sandbox: Sandbox = Depends(current_sandbox),
    db: Session = Depends(get_db),
) -> EnrollmentOut:
    enrollment = own_enrollment(db, sandbox, enrollment_id)
    return _out(db, enrollment, challenge_of(db, enrollment).goal_m)


@router.post("/enrollments/{enrollment_id}/finish")
def finish(
    enrollment_id: uuid.UUID,
    body: FinishIn,
    sandbox: Sandbox = Depends(current_sandbox),
    _: None = Depends(count_write),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> EnrollmentOut:
    enrollment = own_enrollment(db, sandbox, enrollment_id)
    if enrollment.finished_at is not None:
        raise ProblemError(
            409, "already-finished", "Already finished", "This challenge is already finished."
        )
    goal_m = challenge_of(db, enrollment).goal_m
    if _progress_m(db, enrollment) < goal_m:
        raise ProblemError(
            409, "not-finished", "Goal not reached", "The distance goal has not been reached yet."
        )
    selfie = db.scalars(
        select(Selfie).where(
            Selfie.id == body.selfie_id,
            Selfie.sandbox_id == sandbox.id,
            Selfie.enrollment_id == enrollment.id,
            Selfie.kind == "finish",
        )
    ).first()
    if selfie is None:
        raise ProblemError(
            422, "bad-selfie", "Bad finish selfie", "Use a finish selfie taken for this challenge."
        )
    enrollment.finished_at = now
    enrollment.finish_selfie_id = selfie.id
    db.flush()
    return _out(db, enrollment, goal_m)
