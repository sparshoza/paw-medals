"""Request and response shapes for dogs."""

import uuid
from datetime import date
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from paw_medals.domain.breeds import BREEDS

EARLIEST_BIRTHDATE = date(1996, 1, 1)
MAX_WEIGHT_LB = 250

_CANONICAL = {b.casefold(): b for b in BREEDS}


def _canonical_breed(value: str) -> str:
    found = _CANONICAL.get(value.strip().casefold())
    if found is None:
        raise ValueError("unknown breed")
    return found


Breed = Annotated[str, AfterValidator(_canonical_breed)]
Weight = Annotated[float, Field(gt=0, le=MAX_WEIGHT_LB, allow_inf_nan=False)]
Name = Annotated[str, Field(min_length=1, max_length=80)]


def check_birthdate(value: date, today: date) -> date:
    if value > today:
        raise ValueError("birthdate cannot be in the future")
    if value < EARLIEST_BIRTHDATE:
        raise ValueError("birthdate cannot be before 1996-01-01")
    return value


class DogCreate(BaseModel):
    name: Name
    breed: Breed
    weight_lb: Weight
    birthdate: date


class DogPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Name | None = None
    breed: Breed | None = None
    weight_lb: Weight | None = None
    birthdate: date | None = None


class DogOut(BaseModel):
    id: uuid.UUID
    name: str
    breed: str
    weight_lb: float
    birthdate: date
    division: str
    senior: bool
