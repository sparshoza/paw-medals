"""Marathon mode: monthly races, runs and GPS track ingestion."""

import uuid
from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from paw_medals.db import get_db
from paw_medals.domain.divisions import is_senior, size_division
from paw_medals.domain.tracks import TrackPoint
from paw_medals.models import Dog, Race, Run, Sandbox, Selfie
from paw_medals.problems import ProblemError
from paw_medals.races.service import accept_until, from_stored, judge, merge_points
from paw_medals.sandbox.auth import count_write, current_sandbox, get_now
from paw_medals.schemas.races import (
    MAX_POINTS_PER_RUN,
    PointsIn,
    PointsOut,
    RaceOut,
    RunOut,
    RunSummary,
    StartRunIn,
)

router = APIRouter(tags=["races"])


def _not_found(what: str) -> ProblemError:
    return ProblemError(404, "not-found", "Not found", f"No such {what}.")


def _run_out(run: Run) -> RunOut:
    return RunOut.model_validate(
        {
            "id": run.id,
            "division": run.division,
            "senior": run.senior,
            "started_at": run.started_at.astimezone(UTC),
            "status": run.status,
            "distance_m": run.distance_m,
            "elapsed_s": run.elapsed_s,
            "flags": list(run.flags or []),
        }
    )


def own_run_locked(db: Session, sandbox: Sandbox, run_id: uuid.UUID) -> Run:
    """The caller's run, row-locked so writers (points, finish, selfies) serialize."""
    run = db.scalars(
        select(Run).where(Run.id == run_id, Run.sandbox_id == sandbox.id).with_for_update()
    ).first()
    if run is None:
        raise _not_found("run")
    return run


def _own_open_run(db: Session, sandbox: Sandbox, run_id: uuid.UUID) -> Run:
    run = own_run_locked(db, sandbox, run_id)
    if run.status != "open":
        raise ProblemError(409, "run-closed", "Run closed", "This run has already finished.")
    return run


def _race_of(db: Session, run: Run) -> Race:
    race = db.get(Race, run.race_id)
    if race is None:  # unreachable: runs.race_id is a foreign key
        raise _not_found("race")
    return race


@router.get("/races")
def list_races(
    state: Literal["open", "past"] = "open",
    _: Sandbox = Depends(current_sandbox),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> list[RaceOut]:
    query = select(Race)
    if state == "open":
        query = query.where(Race.window_start <= now, Race.window_end > now)
        query = query.order_by(Race.window_end, Race.slug)
    else:
        query = query.where(Race.window_end <= now).order_by(Race.window_end.desc(), Race.slug)
    return [
        RaceOut(
            slug=r.slug,
            title=r.title,
            distance_m=r.distance_m,
            window_start=r.window_start,
            window_end=r.window_end,
            medal_name=r.medal_name,
        )
        for r in db.scalars(query)
    ]


@router.get("/runs")
def list_runs(
    sandbox: Sandbox = Depends(current_sandbox), db: Session = Depends(get_db)
) -> list[RunSummary]:
    """The caller's runs, newest first."""
    rows = db.execute(
        select(Run, Race.slug, Race.title)
        .join(Race, Race.id == Run.race_id)
        .where(Run.sandbox_id == sandbox.id)
        .order_by(Run.started_at.desc(), Run.id)
    ).all()
    return [
        RunSummary.model_validate(
            {
                "id": run.id,
                "race_slug": slug,
                "race_title": title,
                "dog_id": run.dog_id,
                "status": run.status,
                "started_at": run.started_at.astimezone(UTC),
                "finished_at": run.finished_at.astimezone(UTC) if run.finished_at else None,
                "distance_m": run.distance_m,
                "elapsed_s": run.elapsed_s,
            }
        )
        for run, slug, title in rows
    ]


@router.get("/runs/{run_id}")
def get_run(
    run_id: uuid.UUID,
    sandbox: Sandbox = Depends(current_sandbox),
    db: Session = Depends(get_db),
) -> RunOut:
    """One of the caller's runs; seeded and other visitors' runs are not found."""
    run = db.scalars(select(Run).where(Run.id == run_id, Run.sandbox_id == sandbox.id)).first()
    if run is None:
        raise _not_found("run")
    return _run_out(run)


@router.post("/races/{slug}/runs", status_code=201)
def start_run(
    slug: str,
    body: StartRunIn,
    sandbox: Sandbox = Depends(current_sandbox),
    _: None = Depends(count_write),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> RunOut:
    race = db.scalars(select(Race).where(Race.slug == slug)).first()
    if race is None:
        raise _not_found("race")
    dog = db.scalars(select(Dog).where(Dog.id == body.dog_id, Dog.sandbox_id == sandbox.id)).first()
    if dog is None:
        raise _not_found("dog")
    if not race.window_start <= now < race.window_end:
        raise ProblemError(
            409, "window-closed", "Window closed", "This race is not open right now."
        )
    conflict = ProblemError(
        409, "already-entered", "Already entered", "This dog already has a run in this race."
    )
    if db.scalars(select(Run.id).where(Run.race_id == race.id, Run.dog_id == dog.id)).first():
        raise conflict
    run = Run(
        sandbox_id=sandbox.id,
        race_id=race.id,
        dog_id=dog.id,
        division=size_division(dog.weight_lb).value,
        senior=is_senior(dog.birthdate, race.window_start.astimezone(UTC).date()),
        breed=dog.breed,
        started_at=now,
        points=[],
        status="open",
        flags=[],
    )
    db.add(run)
    try:
        with db.begin_nested():
            db.flush()
    except IntegrityError:
        raise conflict from None
    return _run_out(run)


@router.post("/runs/{run_id}/points")
def add_points(
    run_id: uuid.UUID,
    body: PointsIn,
    sandbox: Sandbox = Depends(current_sandbox),
    _: None = Depends(count_write),
    db: Session = Depends(get_db),
) -> PointsOut:
    run = _own_open_run(db, sandbox, run_id)
    latest = accept_until(_race_of(db, run).window_end)
    incoming = [TrackPoint(t=p.t.astimezone(UTC), lat=p.lat, lon=p.lon) for p in body.points]
    if any(p.t < run.started_at or p.t > latest for p in incoming):
        raise ProblemError(
            422,
            "out-of-window",
            "Point out of window",
            "Points must fall between the run start and two hours after the race window.",
        )
    before = len(run.points or [])
    merged = merge_points(run.points or [], incoming)
    if len(merged) > MAX_POINTS_PER_RUN:
        raise ProblemError(
            422,
            "too-many-points",
            "Too many points",
            f"A run can store at most {MAX_POINTS_PER_RUN} points.",
        )
    run.points = merged
    db.flush()
    return PointsOut(accepted=len(run.points) - before)


@router.post("/runs/{run_id}/finish")
def finish_run(
    run_id: uuid.UUID,
    sandbox: Sandbox = Depends(current_sandbox),
    _: None = Depends(count_write),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> RunOut:
    run = _own_open_run(db, sandbox, run_id)
    race = _race_of(db, run)
    kinds = set(
        db.scalars(
            select(Selfie.kind).where(
                Selfie.run_id == run.id,
                Selfie.sandbox_id == sandbox.id,
                Selfie.taken_at >= run.started_at,
                Selfie.taken_at <= accept_until(race.window_end),
            )
        )
    )
    verdict = judge(from_stored(run.points or []), race.distance_m, {"start", "finish"} <= kinds)
    run.finished_at = now
    run.distance_m = verdict.distance_m
    run.elapsed_s = verdict.elapsed_s
    run.status = verdict.status
    run.flags = verdict.flags
    db.flush()
    return _run_out(run)
