"""Dogs in the caller's sandbox."""

import uuid
from datetime import UTC, date, datetime

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from paw_medals.db import get_db
from paw_medals.domain.divisions import is_senior, size_division
from paw_medals.models import Dog, Sandbox
from paw_medals.problems import ProblemError
from paw_medals.sandbox.auth import count_write, current_sandbox, get_now
from paw_medals.schemas.dogs import DogCreate, DogOut, DogPatch, check_birthdate

router = APIRouter(tags=["dogs"])


def _today(now: datetime) -> date:
    return now.astimezone(UTC).date()


def _out(dog: Dog, today: date) -> DogOut:
    return DogOut(
        id=dog.id,
        name=dog.name,
        breed=dog.breed,
        weight_lb=dog.weight_lb,
        birthdate=dog.birthdate,
        division=size_division(dog.weight_lb).value,
        senior=is_senior(dog.birthdate, today),
    )


def _checked_birthdate(value: date, today: date) -> date:
    try:
        return check_birthdate(value, today)
    except ValueError as exc:
        raise ProblemError(422, "validation-error", "Invalid birthdate", str(exc)) from None


@router.post("/dogs", status_code=201)
def create_dog(
    body: DogCreate,
    sandbox: Sandbox = Depends(current_sandbox),
    _: None = Depends(count_write),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> DogOut:
    today = _today(now)
    dog = Dog(
        sandbox_id=sandbox.id,
        name=body.name,
        breed=body.breed,
        weight_lb=body.weight_lb,
        birthdate=_checked_birthdate(body.birthdate, today),
        is_demo_persona=False,
    )
    db.add(dog)
    db.flush()
    return _out(dog, today)


@router.get("/dogs")
def list_dogs(
    sandbox: Sandbox = Depends(current_sandbox),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> list[DogOut]:
    today = _today(now)
    rows = db.scalars(
        select(Dog).where(Dog.sandbox_id == sandbox.id).order_by(Dog.created_at, Dog.id)
    )
    return [_out(d, today) for d in rows]


@router.patch("/dogs/{dog_id}")
def patch_dog(
    dog_id: uuid.UUID,
    body: DogPatch,
    sandbox: Sandbox = Depends(current_sandbox),
    _: None = Depends(count_write),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> DogOut:
    today = _today(now)
    dog = db.scalars(select(Dog).where(Dog.id == dog_id, Dog.sandbox_id == sandbox.id)).first()
    if dog is None:
        raise ProblemError(404, "not-found", "Not found", "No such dog.")
    changes = body.model_dump(exclude_unset=True)
    for field, value in changes.items():
        if value is None:
            raise ProblemError(422, "validation-error", "Invalid field", f"{field} cannot be null.")
    if "birthdate" in changes:
        changes["birthdate"] = _checked_birthdate(changes["birthdate"], today)
    for field, value in changes.items():
        setattr(dog, field, value)
    db.flush()
    return _out(dog, today)
