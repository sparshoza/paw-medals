"""Rendered rewards: reward card, framed finish-selfie print and podium print as PNGs."""

import uuid
from datetime import UTC, date

from botocore.exceptions import BotoCoreError, ClientError
from fastapi import APIRouter, Depends, Response
from PIL import Image
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from paw_medals.db import get_db
from paw_medals.domain.divisions import Division
from paw_medals.domain.ranking import podium
from paw_medals.models import Challenge, Dog, Race, Run, Sandbox, Selfie
from paw_medals.problems import ProblemError
from paw_medals.rewards.render import (
    caption_for,
    distance_label,
    render_framed_print,
    render_podium_print,
    render_reward_card,
)
from paw_medals.routes.challenges import own_enrollment
from paw_medals.routes.leaderboards import visible_ranked_runs
from paw_medals.sandbox.auth import current_sandbox
from paw_medals.storage.blobs import BlobStore, get_blob_store

router = APIRouter(tags=["rewards"])

CACHE_CONTROL = "private, max-age=300"


def _png(data: bytes) -> Response:
    return Response(content=data, media_type="image/png", headers={"Cache-Control": CACHE_CONTROL})


def _not_found(what: str) -> ProblemError:
    return ProblemError(404, "not-found", "Not found", f"No such {what}.")


def _unavailable() -> ProblemError:
    return ProblemError(
        404,
        "reward-unavailable",
        "Reward unavailable",
        "The finish selfie for this reward could not be loaded.",
    )


def _framed_print(blobs: BlobStore, storage_key: str, caption: str) -> bytes:
    """Render the framed print; a missing or undecodable selfie is a 404, never a 500."""
    try:
        selfie = blobs.get(storage_key)
    except (KeyError, ClientError, BotoCoreError):
        raise _unavailable() from None
    try:
        return render_framed_print(selfie, caption)
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        raise _unavailable() from None


def _finished_enrollment(
    db: Session, sandbox: Sandbox, enrollment_id: uuid.UUID
) -> tuple[Dog, Challenge, date, Selfie | None]:
    enrollment = own_enrollment(db, sandbox, enrollment_id)
    if enrollment.finished_at is None:
        raise ProblemError(
            409, "not-finished", "Not finished", "Rewards unlock once the challenge is finished."
        )
    dog = db.get(Dog, enrollment.dog_id)
    challenge = db.get(Challenge, enrollment.challenge_id)
    if dog is None or challenge is None:  # unreachable: both are foreign keys
        raise _not_found("enrollment")
    selfie = db.get(Selfie, enrollment.finish_selfie_id) if enrollment.finish_selfie_id else None
    return dog, challenge, enrollment.finished_at.astimezone(UTC).date(), selfie


@router.get("/enrollments/{enrollment_id}/reward/card.png")
def reward_card(
    enrollment_id: uuid.UUID,
    sandbox: Sandbox = Depends(current_sandbox),
    db: Session = Depends(get_db),
) -> Response:
    dog, challenge, finished_on, _ = _finished_enrollment(db, sandbox, enrollment_id)
    return _png(
        render_reward_card(dog.name, challenge.title, distance_label(challenge.goal_m), finished_on)
    )


@router.get("/enrollments/{enrollment_id}/reward/print.png")
def reward_print(
    enrollment_id: uuid.UUID,
    sandbox: Sandbox = Depends(current_sandbox),
    db: Session = Depends(get_db),
    blobs: BlobStore = Depends(get_blob_store),
) -> Response:
    dog, challenge, _, selfie = _finished_enrollment(db, sandbox, enrollment_id)
    if selfie is None:
        raise _not_found("finish selfie")
    caption = caption_for(dog.name, challenge.title)
    return _png(_framed_print(blobs, selfie.storage_key, caption))


def _visible_run(db: Session, sandbox: Sandbox, run_id: uuid.UUID) -> Run:
    """A run in the shared pool or the caller's sandbox, the same pool the leaderboard shows."""
    run = db.scalars(
        select(Run).where(
            Run.id == run_id, or_(Run.sandbox_id.is_(None), Run.sandbox_id == sandbox.id)
        )
    ).first()
    if run is None:
        raise _not_found("run")
    return run


def _race_and_dog(db: Session, run: Run) -> tuple[Race, Dog]:
    race = db.get(Race, run.race_id)
    dog = db.get(Dog, run.dog_id)
    if race is None or dog is None:  # unreachable: both are foreign keys
        raise _not_found("run")
    return race, dog


@router.get("/runs/{run_id}/podium.png")
def run_podium(
    run_id: uuid.UUID,
    sandbox: Sandbox = Depends(current_sandbox),
    db: Session = Depends(get_db),
) -> Response:
    run = _visible_run(db, sandbox, run_id)
    if run.status != "ranked" or run.elapsed_s is None:
        raise _not_found("podium place")
    pool = visible_ranked_runs(db, sandbox, run.race_id)
    places: list[tuple[int, str]] = [
        (place, run.division)
        for place, ranked in podium(pool, Division(run.division))
        if ranked.run_id == run.id
    ]
    if run.senior:
        places += [
            (place, "senior")
            for place, ranked in podium(pool, None, senior=True)
            if ranked.run_id == run.id
        ]
    if not places:
        raise _not_found("podium place")
    place, board = min(places, key=lambda p: p[0])  # best place wins; division wins a tie
    race, dog = _race_and_dog(db, run)
    return _png(render_podium_print(dog.name, race.title, board, place, run.elapsed_s))


@router.get("/runs/{run_id}/print.png")
def run_print(
    run_id: uuid.UUID,
    sandbox: Sandbox = Depends(current_sandbox),
    db: Session = Depends(get_db),
    blobs: BlobStore = Depends(get_blob_store),
) -> Response:
    run = _visible_run(db, sandbox, run_id)
    if run.status != "ranked":
        raise ProblemError(
            409, "not-ranked", "Not ranked", "Only ranked runs get a framed finish-selfie print."
        )
    selfie = db.scalars(
        select(Selfie)
        .where(Selfie.run_id == run.id, Selfie.kind == "finish")
        .order_by(Selfie.taken_at.desc(), Selfie.id)
    ).first()
    if selfie is None:
        raise _not_found("finish selfie")
    race, dog = _race_and_dog(db, run)
    caption = caption_for(dog.name, race.title)
    return _png(_framed_print(blobs, selfie.storage_key, caption))
