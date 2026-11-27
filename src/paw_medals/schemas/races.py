"""Request and response shapes for races and runs."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, Field

MAX_POINTS_PER_REQUEST = 5000
MAX_POINTS_PER_RUN = 50000


class RaceOut(BaseModel):
    slug: str
    title: str
    distance_m: int
    window_start: datetime
    window_end: datetime
    medal_name: str


class StartRunIn(BaseModel):
    dog_id: uuid.UUID


class PointIn(BaseModel):
    t: AwareDatetime
    lat: Annotated[float, Field(ge=-90, le=90, allow_inf_nan=False)]
    lon: Annotated[float, Field(ge=-180, le=180, allow_inf_nan=False)]


class PointsIn(BaseModel):
    points: Annotated[list[PointIn], Field(min_length=1, max_length=MAX_POINTS_PER_REQUEST)]


class PointsOut(BaseModel):
    accepted: int


class RunOut(BaseModel):
    id: uuid.UUID
    division: str
    senior: bool
    started_at: datetime
    status: Literal["open", "ranked", "flagged"]
    distance_m: int | None
    elapsed_s: int | None
    flags: list[str]


class RunSummary(BaseModel):
    id: uuid.UUID
    race_slug: str
    race_title: str
    dog_id: uuid.UUID
    status: Literal["open", "ranked", "flagged"]
    started_at: datetime
    finished_at: datetime | None
    distance_m: int | None
    elapsed_s: int | None
