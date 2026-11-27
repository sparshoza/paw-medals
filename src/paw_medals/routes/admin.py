"""Demo admin: held-run review and a simulated fulfilment queue, scoped to the sandbox."""

import uuid
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from paw_medals.db import get_db
from paw_medals.domain.divisions import Division
from paw_medals.domain.ranking import podium
from paw_medals.models import Challenge, Dog, Enrollment, Race, Run, Sandbox
from paw_medals.problems import ProblemError
from paw_medals.routes.leaderboards import visible_ranked_runs
from paw_medals.sandbox.auth import count_write, current_sandbox, get_now

router = APIRouter(prefix="/admin", tags=["admin"])

ENROLLMENT_ITEMS = ["medal", "collar-charm", "framed-print"]
RUN_ITEMS = ["race-medal", "framed-print"]


class FlaggedRunOut(BaseModel):
    id: uuid.UUID
    dog_name: str
    race_title: str
    status: str
    elapsed_s: int | None
    flags: list[str]


class DecisionIn(BaseModel):
    approve: bool


class FulfilmentOut(BaseModel):
    kind: Literal["enrollment", "run"]
    id: uuid.UUID
    dog_name: str
    title: str
    items: list[str]
    shipped_at: datetime | None


def _not_found(what: str) -> ProblemError:
    return ProblemError(404, "not-found", "Not found", f"No such {what}.")


def _already_shipped() -> ProblemError:
    return ProblemError(409, "already-shipped", "Already shipped", "This order has shipped.")


def _flagged_out(run: Run, dog_name: str, race_title: str) -> FlaggedRunOut:
    return FlaggedRunOut(
        id=run.id,
        dog_name=dog_name,
        race_title=race_title,
        status=run.status,
        elapsed_s=run.elapsed_s,
        flags=list(run.flags or []),
    )


@router.get("/flagged-runs")
def flagged_runs(
    sandbox: Sandbox = Depends(current_sandbox), db: Session = Depends(get_db)
) -> list[FlaggedRunOut]:
    rows = db.execute(
        select(Run, Dog.name, Race.title)
        .join(Dog, Dog.id == Run.dog_id)
        .join(Race, Race.id == Run.race_id)
        .where(Run.sandbox_id == sandbox.id, Run.status == "flagged")
        .order_by(Run.created_at, Run.id)
    ).all()
    return [_flagged_out(run, name, title) for run, name, title in rows]


@router.post("/runs/{run_id}/decision")
def decide(
    run_id: uuid.UUID,
    body: DecisionIn,
    sandbox: Sandbox = Depends(current_sandbox),
    _: None = Depends(count_write),
    db: Session = Depends(get_db),
) -> FlaggedRunOut:
    run = db.scalars(
        select(Run).where(Run.id == run_id, Run.sandbox_id == sandbox.id).with_for_update()
    ).first()
    if run is None:
        raise _not_found("run")
    if run.status != "flagged":
        raise ProblemError(409, "not-flagged", "Not held", "Only flagged runs can be decided.")
    if body.approve:
        if run.elapsed_s is None:
            raise ProblemError(409, "no-time", "No finish time", "This run has no finish time.")
        run.status = "ranked"
    run.flags = [*(run.flags or []), "approved" if body.approve else "rejected"]
    db.flush()
    dog = db.get(Dog, run.dog_id)
    race = db.get(Race, run.race_id)
    return _flagged_out(run, dog.name if dog else "", race.title if race else "")


def _podium_ids(db: Session, sandbox: Sandbox, race_id: uuid.UUID) -> set[uuid.UUID]:
    """Runs on a division or senior podium, from the same pool the leaderboard shows."""
    runs = visible_ranked_runs(db, sandbox, race_id)
    placed = [run for d in Division for _, run in podium(runs, d)]
    placed += [run for _, run in podium(runs, None, senior=True)]
    return {r.run_id for r in placed}


def _run_items(db: Session, sandbox: Sandbox, run: Run) -> list[str]:
    if run.id in _podium_ids(db, sandbox, run.race_id):
        return [*RUN_ITEMS, "podium-print"]
    return list(RUN_ITEMS)


@router.get("/fulfilment")
def fulfilment(
    sandbox: Sandbox = Depends(current_sandbox), db: Session = Depends(get_db)
) -> list[FulfilmentOut]:
    out: list[FulfilmentOut] = []
    enrollments = db.execute(
        select(Enrollment, Dog.name, Challenge.title)
        .join(Dog, Dog.id == Enrollment.dog_id)
        .join(Challenge, Challenge.id == Enrollment.challenge_id)
        .where(
            Enrollment.sandbox_id == sandbox.id,
            Enrollment.finished_at.is_not(None),
            Enrollment.shipped_at.is_(None),
        )
        .order_by(Enrollment.finished_at, Enrollment.id)
    ).all()
    for enrollment, dog_name, title in enrollments:
        out.append(
            FulfilmentOut(
                kind="enrollment",
                id=enrollment.id,
                dog_name=dog_name,
                title=title,
                items=list(ENROLLMENT_ITEMS),
                shipped_at=None,
            )
        )
    runs = db.execute(
        select(Run, Dog.name, Race.title)
        .join(Dog, Dog.id == Run.dog_id)
        .join(Race, Race.id == Run.race_id)
        .where(
            Run.sandbox_id == sandbox.id,
            Run.status == "ranked",
            Run.elapsed_s.is_not(None),
            Run.shipped_at.is_(None),
        )
        .order_by(Run.finished_at, Run.id)
    ).all()
    podiums: dict[uuid.UUID, set[uuid.UUID]] = {}
    for run, dog_name, title in runs:
        if run.race_id not in podiums:
            podiums[run.race_id] = _podium_ids(db, sandbox, run.race_id)
        items = [*RUN_ITEMS, "podium-print"] if run.id in podiums[run.race_id] else RUN_ITEMS
        out.append(
            FulfilmentOut(
                kind="run",
                id=run.id,
                dog_name=dog_name,
                title=title,
                items=list(items),
                shipped_at=None,
            )
        )
    return out


@router.post("/fulfilment/{item_id}/shipped")
def mark_shipped(
    item_id: uuid.UUID,
    sandbox: Sandbox = Depends(current_sandbox),
    _: None = Depends(count_write),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> FulfilmentOut:
    enrollment = db.scalars(
        select(Enrollment)
        .where(
            Enrollment.id == item_id,
            Enrollment.sandbox_id == sandbox.id,
            Enrollment.finished_at.is_not(None),
        )
        .with_for_update()
    ).first()
    if enrollment is not None:
        if enrollment.shipped_at is not None:
            raise _already_shipped()
        enrollment.shipped_at = now
        db.flush()
        dog = db.get(Dog, enrollment.dog_id)
        challenge = db.get(Challenge, enrollment.challenge_id)
        return FulfilmentOut(
            kind="enrollment",
            id=enrollment.id,
            dog_name=dog.name if dog else "",
            title=challenge.title if challenge else "",
            items=list(ENROLLMENT_ITEMS),
            shipped_at=now,
        )
    run = db.scalars(
        select(Run)
        .where(Run.id == item_id, Run.sandbox_id == sandbox.id, Run.status == "ranked")
        .with_for_update()
    ).first()
    if run is None:
        raise _not_found("shipment")
    if run.shipped_at is not None:
        raise _already_shipped()
    run.shipped_at = now
    db.flush()
    dog = db.get(Dog, run.dog_id)
    race = db.get(Race, run.race_id)
    return FulfilmentOut(
        kind="run",
        id=run.id,
        dog_name=dog.name if dog else "",
        title=race.title if race else "",
        items=_run_items(db, sandbox, run),
        shipped_at=now,
    )
