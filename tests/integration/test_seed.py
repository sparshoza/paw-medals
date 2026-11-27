from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from paw_medals.domain.divisions import Division
from paw_medals.models import Challenge, Dog, Race, Run
from paw_medals.seed.build import build_seed, race_week_window

pytestmark = pytest.mark.integration

NOW = datetime(2026, 11, 27, 12, 0, tzinfo=UTC)


def _counts(db: Session) -> tuple[int, int, int, int]:
    return tuple(  # type: ignore[return-value]
        db.scalar(select(func.count()).select_from(model)) or 0
        for model in (Challenge, Dog, Race, Run)
    )


def test_seed_is_idempotent(db: Session) -> None:
    build_seed(db, NOW)
    db.flush()
    first = _counts(db)

    build_seed(db, NOW)
    db.flush()

    assert _counts(db) == first
    assert first[1] >= 60


def test_seed_has_open_race_and_all_divisions(db: Session) -> None:
    build_seed(db, NOW)
    db.flush()

    open_races = db.scalars(
        select(Race).where(Race.window_start <= NOW, Race.window_end > NOW)
    ).all()
    assert len(open_races) == 1
    race = open_races[0]
    assert (race.window_start, race.window_end) == race_week_window(NOW)
    assert race.title == "Dog 5K, Nov 27 to Dec 3"
    assert race.distance_m == 5000 and race.medal_name
    assert race.slug == "dog-5k-2026-11-27"

    past = db.scalars(select(Race).where(Race.window_end <= NOW)).all()
    assert len(past) == 3
    ranked = db.scalars(select(Run).where(Run.status == "ranked")).all()
    assert {r.division for r in ranked} == {d.value for d in Division}
    assert any(r.senior for r in ranked)
    assert all(
        r.distance_m is not None and r.distance_m >= 5000 and r.elapsed_s and r.finished_at
        for r in ranked
    )
    assert db.scalars(select(Run).where(Run.status == "flagged")).first() is not None
    assert all(r.sandbox_id is None for r in db.scalars(select(Run)))
    assert all(d.sandbox_id is None for d in db.scalars(select(Dog)))


def test_seed_challenges_and_persona(db: Session) -> None:
    build_seed(db, NOW)
    db.flush()

    goals = {c.slug: c.goal_m for c in db.scalars(select(Challenge))}
    assert goals == {"miles-50": 80467, "miles-100": 160934}
    persona = db.scalars(select(Dog).where(Dog.is_demo_persona.is_(True))).one()
    assert (persona.name, persona.breed, persona.weight_lb) == ("Biscuit", "Mixed breed", 30)
    mixed = db.scalar(select(func.count()).select_from(Dog).where(Dog.breed == "Mixed breed"))
    assert (mixed or 0) >= 4


def _windows(db: Session) -> dict[str, tuple[datetime, datetime]]:
    return {r.slug: (r.window_start, r.window_end) for r in db.scalars(select(Race))}


def test_seeding_on_other_dates_never_moves_existing_races(db: Session) -> None:
    build_seed(db, NOW)
    db.flush()
    before = _windows(db)

    for later in (NOW + timedelta(days=1), NOW + timedelta(days=7), NOW + timedelta(days=40)):
        build_seed(db, later)
        db.flush()
        after = _windows(db)
        assert all(after[slug] == window for slug, window in before.items())

    races = {r.id: r for r in db.scalars(select(Race))}
    for run in db.scalars(select(Run)):
        race = races[run.race_id]
        assert run.finished_at is not None
        assert race.window_start <= run.started_at < run.finished_at <= race.window_end


def _open_races(db: Session, now: datetime) -> list[Race]:
    return list(
        db.scalars(select(Race).where(Race.window_start <= now, Race.window_end > now)).all()
    )


def _shared_ranked(db: Session, race: Race) -> list[Run]:
    return list(
        db.scalars(
            select(Run).where(
                Run.race_id == race.id, Run.sandbox_id.is_(None), Run.status == "ranked"
            )
        ).all()
    )


@pytest.mark.parametrize(
    "now",
    [
        datetime(2026, 12, 2, 15, 0, tzinfo=UTC),  # Wednesday
        datetime(2026, 11, 28, 18, 0, tzinfo=UTC),  # Saturday
    ],
)
def test_open_race_exists_midweek_and_at_weekend(db: Session, now: datetime) -> None:
    build_seed(db, now)
    db.flush()

    open_races = _open_races(db, now)
    assert len(open_races) == 1
    race = open_races[0]
    assert _shared_ranked(db, race)
    assert all(
        r.finished_at is not None and race.window_start <= r.started_at < r.finished_at <= now
        for r in db.scalars(select(Run).where(Run.race_id == race.id))
    )


def test_every_started_race_has_ranked_runs_after_seeding_at_several_dates(db: Session) -> None:
    clocks = (
        NOW,
        NOW + timedelta(days=5),
        NOW + timedelta(days=8),
        NOW + timedelta(days=15),
        NOW + timedelta(days=40),
    )
    for now in clocks:
        build_seed(db, now)
        db.flush()
        assert len(_open_races(db, now)) == 1
        started = db.scalars(select(Race).where(Race.window_start <= now)).all()
        assert all(_shared_ranked(db, race) for race in started)
        assert all(
            r.finished_at is not None and r.finished_at <= now for r in db.scalars(select(Run))
        )
    races = db.scalars(select(Race)).all()
    titles = {r.title for r in races}
    assert len(titles) == len(races)


def test_backfills_a_past_race_without_runs(db: Session) -> None:
    empty = Race(
        slug="dog-5k-2026-06-05",
        title="Dog 5K, Jun 5 to Jun 7",
        distance_m=5000,
        window_start=datetime(2026, 6, 5, 4, 0, tzinfo=UTC),
        window_end=datetime(2026, 6, 8, 4, 0, tzinfo=UTC),
        medal_name="June 5K Medal",
    )
    db.add(empty)
    db.flush()

    build_seed(db, NOW)
    db.flush()

    assert _shared_ranked(db, empty)
