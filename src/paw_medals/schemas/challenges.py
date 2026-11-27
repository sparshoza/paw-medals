"""Request and response shapes for challenges, walks and enrollments."""

import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field

MAX_WALK_M = 100000


class ChallengeOut(BaseModel):
    slug: str
    title: str
    goal_m: int


class EnrollIn(BaseModel):
    dog_id: uuid.UUID


class WalkIn(BaseModel):
    dog_id: uuid.UUID
    distance_m: Annotated[int, Field(gt=0, le=MAX_WALK_M)]
    walked_on: date
    source: Literal["manual", "tracked"]


class WalkOut(BaseModel):
    credited_m: int
    flagged: bool


class EnrollmentOut(BaseModel):
    progress_m: int
    goal_m: int
    stamps_earned: int
    stamps_total: int
    finished_at: datetime | None


class EnrolledOut(EnrollmentOut):
    id: uuid.UUID
    dog_id: uuid.UUID
    challenge_slug: str


class EnrollmentSummary(EnrolledOut):
    title: str


class FinishIn(BaseModel):
    selfie_id: uuid.UUID
