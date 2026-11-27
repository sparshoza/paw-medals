"""Public per-race leaderboards with podium and best-in-breed badges."""

import uuid
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from paw_medals.db import get_db
from paw_medals.domain.divisions import Division
from paw_medals.domain.ranking import RankedRun, best_in_breed, podium, rank
from paw_medals.models import Dog, Race, Run, Sandbox
from paw_medals.problems import ProblemError
from paw_medals.sandbox.auth import current_sandbox

router = APIRouter(tags=["leaderboards"])

Board = Literal["overall", "toy", "small", "medium", "large", "giant", "senior"]


class LeaderboardEntry(BaseModel):
    rank: int
    run_id: uuid.UUID
    mine: bool
    dog_name: str
    breed: str
    elapsed_s: int
    badges: list[str]


class LeaderboardOut(BaseModel):
    entries: list[LeaderboardEntry]


def _badges(runs: list[RankedRun]) -> dict[uuid.UUID, list[str]]:
    badges: dict[uuid.UUID, list[str]] = {r.run_id: [] for r in runs}
    for division in Division:
        for place, run in podium(runs, division):
            badges[run.run_id].append(f"podium-{division.value}-{place}")
    for place, run in podium(runs, None, senior=True):
        badges[run.run_id].append(f"podium-senior-{place}")
    for run in best_in_breed(runs).values():
        badges[run.run_id].append("best-in-breed")
    return badges


def visible_ranked_runs(db: Session, sandbox: Sandbox, race_id: uuid.UUID) -> list[RankedRun]:
    """Ranked runs a caller may see: shared rows plus their own sandbox, in finish order."""
    rows = db.execute(
        select(Run, Dog.name)
        .join(Dog, Dog.id == Run.dog_id)
        .where(
            Run.race_id == race_id,
            Run.status == "ranked",
            Run.elapsed_s.is_not(None),
            or_(Run.sandbox_id.is_(None), Run.sandbox_id == sandbox.id),
        )
        .order_by(Run.finished_at, Run.id)
    ).all()
    return [
        RankedRun(
            run_id=run.id,
            dog_name=name,
            breed=run.breed,
            division=Division(run.division),
            senior=run.senior,
            elapsed_s=run.elapsed_s or 0,
        )
        for run, name in rows
    ]


@router.get("/races/{slug}/leaderboard")
def leaderboard(
    slug: str,
    board: Board = "overall",
    sandbox: Sandbox = Depends(current_sandbox),
    db: Session = Depends(get_db),
) -> LeaderboardOut:
    race = db.scalars(select(Race).where(Race.slug == slug)).first()
    if race is None:
        raise ProblemError(404, "not-found", "Not found", "No such race.")
    runs = visible_ranked_runs(db, sandbox, race.id)
    mine = set(
        db.scalars(select(Run.id).where(Run.race_id == race.id, Run.sandbox_id == sandbox.id))
    )
    badges = _badges(runs)
    if board == "overall":
        pool = runs
    elif board == "senior":
        pool = [r for r in runs if r.senior]
    else:
        pool = [r for r in runs if r.division.value == board]
    return LeaderboardOut(
        entries=[
            LeaderboardEntry(
                rank=place,
                run_id=run.run_id,
                mine=run.run_id in mine,
                dog_name=run.dog_name,
                breed=run.breed,
                elapsed_s=run.elapsed_s,
                badges=badges[run.run_id],
            )
            for place, run in rank(pool)
        ]
    )
