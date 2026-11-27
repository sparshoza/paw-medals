from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import Engine, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from paw_medals.models import Dog, Race, Run, Sandbox
from tests.integration.conftest import table_names

pytestmark = pytest.mark.integration

EXPECTED = {
    "sandboxes", "dogs", "challenges", "enrollments", "walks", "races", "runs", "selfies",
}  # fmt: skip


def test_migrations_create_tables(engine: Engine) -> None:
    assert table_names(engine) >= EXPECTED


def _race_and_dog(db: Session) -> tuple[Race, Dog]:
    now = datetime.now(UTC)
    sandbox = Sandbox(expires_at=now + timedelta(hours=24), write_count=0, client_hash="h")
    db.add(sandbox)
    db.flush()
    dog = Dog(
        sandbox_id=sandbox.id, name="Biscuit", breed="Beagle", weight_lb=22.0,
        birthdate=date(2020, 1, 1), is_demo_persona=False,
    )  # fmt: skip
    race = Race(
        slug="r1", title="5K", distance_m=5000, window_start=now,
        window_end=now + timedelta(days=7), medal_name="Bronze Bone",
    )  # fmt: skip
    db.add_all([dog, race])
    db.flush()
    return race, dog


def _run(race: Race, dog: Dog) -> Run:
    return Run(
        sandbox_id=dog.sandbox_id, race_id=race.id, dog_id=dog.id, division="S", senior=False,
        breed="Beagle", started_at=datetime.now(UTC), points=[{"lat": 1.0, "lon": 2.0}],
        status="open", flags=["gap"],
    )  # fmt: skip


def test_run_unique_per_race_and_dog(db: Session) -> None:
    race, dog = _race_and_dog(db)
    db.add(_run(race, dog))
    db.flush()
    db.add(_run(race, dog))
    with pytest.raises(IntegrityError):
        db.flush()


def test_run_roundtrips_jsonb_and_array(db: Session) -> None:
    race, dog = _race_and_dog(db)
    run = _run(race, dog)
    db.add(run)
    db.flush()
    db.expire(run)
    loaded = db.scalars(select(Run)).one()
    assert loaded.points == [{"lat": 1.0, "lon": 2.0}]
    assert loaded.flags == ["gap"]


def test_sandbox_delete_cascades_to_dogs(db: Session) -> None:
    _, dog = _race_and_dog(db)
    sandbox = db.get(Sandbox, dog.sandbox_id)
    assert sandbox is not None
    db.execute(Sandbox.__table__.delete().where(Sandbox.id == sandbox.id))
    db.expire_all()
    assert db.scalars(select(Dog)).all() == []
