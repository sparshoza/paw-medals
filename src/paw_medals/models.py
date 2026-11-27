"""SQLAlchemy models. Sandbox-owned rows cascade-delete with their sandbox."""

import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    ARRAY,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, MappedColumn, mapped_column


class Base(DeclarativeBase):
    pass


def _id() -> Mapped[uuid.UUID]:
    return mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


def _created() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), server_default=func.now())


def _sandbox_column(nullable: bool) -> MappedColumn[Any]:
    return mapped_column(
        UUID(as_uuid=True),
        ForeignKey("sandboxes.id", ondelete="CASCADE"),
        nullable=nullable,
        index=True,
    )


class Sandbox(Base):
    __tablename__ = "sandboxes"

    id: Mapped[uuid.UUID] = _id()
    created_at: Mapped[datetime] = _created()
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    write_count: Mapped[int] = mapped_column(Integer, default=0)
    client_hash: Mapped[str] = mapped_column(String(128))


class Dog(Base):
    __tablename__ = "dogs"

    id: Mapped[uuid.UUID] = _id()
    created_at: Mapped[datetime] = _created()
    sandbox_id: Mapped[uuid.UUID | None] = _sandbox_column(nullable=True)
    name: Mapped[str] = mapped_column(String(80))
    breed: Mapped[str] = mapped_column(String(120))
    weight_lb: Mapped[float] = mapped_column(Float)
    birthdate: Mapped[date] = mapped_column(Date)
    is_demo_persona: Mapped[bool] = mapped_column(Boolean, default=False)


class Challenge(Base):
    __tablename__ = "challenges"

    id: Mapped[uuid.UUID] = _id()
    created_at: Mapped[datetime] = _created()
    slug: Mapped[str] = mapped_column(String(80), unique=True)
    title: Mapped[str] = mapped_column(String(200))
    goal_m: Mapped[int] = mapped_column(Integer)


class Enrollment(Base):
    __tablename__ = "enrollments"
    __table_args__ = (
        UniqueConstraint("dog_id", "challenge_id", name="uq_enrollment_dog_challenge"),
    )

    id: Mapped[uuid.UUID] = _id()
    created_at: Mapped[datetime] = _created()
    sandbox_id: Mapped[uuid.UUID] = _sandbox_column(nullable=False)
    dog_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("dogs.id", ondelete="CASCADE"), index=True)
    challenge_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("challenges.id"))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finish_selfie_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("selfies.id", ondelete="SET NULL", use_alter=True, name="fk_enrollment_selfie")
    )
    shipped_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Walk(Base):
    __tablename__ = "walks"
    __table_args__ = (CheckConstraint("source IN ('manual', 'tracked')", name="ck_walk_source"),)

    id: Mapped[uuid.UUID] = _id()
    created_at: Mapped[datetime] = _created()
    sandbox_id: Mapped[uuid.UUID] = _sandbox_column(nullable=False)
    dog_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("dogs.id", ondelete="CASCADE"), index=True)
    source: Mapped[str] = mapped_column(String(16))
    distance_m: Mapped[int] = mapped_column(Integer)
    credited_m: Mapped[int] = mapped_column(Integer)
    walked_on: Mapped[date] = mapped_column(Date)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    flagged: Mapped[bool] = mapped_column(Boolean, default=False)


class Race(Base):
    __tablename__ = "races"

    id: Mapped[uuid.UUID] = _id()
    created_at: Mapped[datetime] = _created()
    slug: Mapped[str] = mapped_column(String(80), unique=True)
    title: Mapped[str] = mapped_column(String(200))
    distance_m: Mapped[int] = mapped_column(Integer)
    window_start: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    window_end: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    medal_name: Mapped[str] = mapped_column(String(120))


class Run(Base):
    __tablename__ = "runs"
    __table_args__ = (
        UniqueConstraint("race_id", "dog_id", name="uq_run_race_dog"),
        CheckConstraint("status IN ('open', 'ranked', 'flagged')", name="ck_run_status"),
    )

    id: Mapped[uuid.UUID] = _id()
    created_at: Mapped[datetime] = _created()
    sandbox_id: Mapped[uuid.UUID | None] = _sandbox_column(nullable=True)
    race_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("races.id"), index=True)
    dog_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("dogs.id", ondelete="CASCADE"))
    division: Mapped[str] = mapped_column(String(16))
    senior: Mapped[bool] = mapped_column(Boolean, default=False)
    breed: Mapped[str] = mapped_column(String(120))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    points: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
    distance_m: Mapped[int | None] = mapped_column(Integer)
    elapsed_s: Mapped[int | None] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(16), default="open")
    flags: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list)
    shipped_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Selfie(Base):
    __tablename__ = "selfies"
    __table_args__ = (CheckConstraint("kind IN ('start', 'finish')", name="ck_selfie_kind"),)

    id: Mapped[uuid.UUID] = _id()
    created_at: Mapped[datetime] = _created()
    sandbox_id: Mapped[uuid.UUID | None] = _sandbox_column(nullable=True)
    run_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("runs.id", ondelete="CASCADE"), index=True
    )
    enrollment_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("enrollments.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(16))
    storage_key: Mapped[str] = mapped_column(String(512))
    taken_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
