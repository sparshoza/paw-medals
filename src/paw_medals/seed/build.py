"""Synthetic seed data for the demo: challenges, races, dogs, ranked runs and the Biscuit persona.

Everything here is invented. Seed rows have no sandbox, so every visitor sees them.
"""

import random
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from paw_medals.domain.divisions import Division, is_senior, size_division
from paw_medals.models import Challenge, Dog, Race, Run

RACE_DISTANCE_M = 5000
PAST_RACES = 3

CHALLENGES: tuple[tuple[str, str, int], ...] = (
    ("miles-50", "50 Mile Challenge", 80467),
    ("miles-100", "100 Mile Challenge", 160934),
)

PERSONA_NAME = "Biscuit"
PERSONA_BREED = "Mixed breed"
PERSONA_WEIGHT_LB = 30.0
PERSONA_BIRTHDATE = date(2022, 3, 14)

# Twelve (breed, weight in lb) per division; weights sit inside the division's range.
_DOGS: dict[Division, tuple[tuple[str, float], ...]] = {
    Division.TOY: (
        ("Chihuahua", 6), ("Yorkshire Terrier", 7), ("Pomeranian", 7), ("Maltese", 8),
        ("Toy Fox Terrier", 8), ("Papillon", 9), ("Mixed breed", 8), ("Mixed breed", 9),
        ("Italian Greyhound", 9), ("Miniature Pinscher", 9), ("Chinese Crested", 9),
        ("Russian Toy", 6),
    ),
    Division.SMALL: (
        ("Pug", 17), ("Havanese", 12), ("Shih Tzu", 14), ("Beagle", 22),
        ("Cavalier King Charles Spaniel", 17), ("French Bulldog", 24), ("Dachshund", 20),
        ("Boston Terrier", 18), ("Cocker Spaniel", 24), ("Mixed breed", 15),
        ("Mixed breed", 22), ("Jack Russell Terrier", 15),
    ),
    Division.MEDIUM: (
        ("Border Collie", 42), ("Australian Cattle Dog", 38), ("Brittany", 35),
        ("Basset Hound", 48), ("Whippet", 30), ("Pembroke Welsh Corgi", 28), ("Shiba Inu", 26),
        ("Standard Schnauzer", 45), ("Mixed breed", 40), ("Mixed breed", 33), ("Beagle", 27),
        ("English Springer Spaniel", 49),
    ),
    Division.LARGE: (
        ("Labrador Retriever", 70), ("Golden Retriever", 65), ("German Shepherd Dog", 78),
        ("Boxer", 66), ("Siberian Husky", 55), ("Poodle", 60), ("Vizsla", 58),
        ("Rhodesian Ridgeback", 80), ("Mixed breed", 62), ("Mixed breed", 72),
        ("Doberman Pinscher", 75), ("Australian Shepherd", 52),
    ),
    Division.GIANT: (
        ("Great Dane", 130), ("Mastiff", 160), ("Saint Bernard", 140), ("Newfoundland", 125),
        ("Bernese Mountain Dog", 95), ("Leonberger", 120), ("Irish Wolfhound", 115),
        ("Great Pyrenees", 100), ("Mixed breed", 95), ("Mixed breed", 105),
        ("Neapolitan Mastiff", 150), ("Tibetan Mastiff", 110),
    ),
}  # fmt: skip

DOG_NAMES: tuple[str, ...] = (
    "Bean", "Juniper", "Waffles", "Pickle", "Olive", "Nacho", "Pepper", "Mango", "Clover",
    "Tater", "Hazel", "Rufus", "Willow", "Ziggy", "Marlowe", "Pancake", "Moxie", "Otis",
    "Poppy", "Gus", "Daisy", "Boone", "Piper", "Sprocket", "Fennel", "Mochi", "Waldo",
    "Tilly", "Bandit", "Cricket", "Dobby", "Ember", "Finnegan", "Gizmo", "Huckleberry",
    "Indie", "Jasper", "Kiwi", "Lulu", "Mitzi", "Noodle", "Opal", "Pippin", "Quincy",
    "Rosie", "Sage", "Tango", "Umber", "Violet", "Winnie", "Yeti", "Zuzu", "Bruno", "Cleo",
    "Doyle", "Elsie", "Frankie", "Gracie", "Hank", "Ivy",
)  # fmt: skip

# Ages in years on the reference date; a few are seniors (8 and over).
_AGES = (2, 3, 5, 7, 9, 4, 10, 1, 6, 8, 3, 11)

# Pace range in seconds per kilometre, by division (smaller dogs trot at a quicker cadence).
_PACE_S_PER_KM: dict[Division, tuple[int, int]] = {
    Division.TOY: (420, 640),
    Division.SMALL: (390, 600),
    Division.MEDIUM: (330, 540),
    Division.LARGE: (320, 520),
    Division.GIANT: (380, 600),
}


def weekend_window(now: datetime, tz: str = "America/New_York") -> tuple[datetime, datetime]:
    """Friday 00:00 to Monday 00:00 local time containing `now`, else the next one (UTC)."""
    zone = ZoneInfo(tz)
    local = now.astimezone(zone)
    # Friday is weekday 4: Fri to Sun look back to this Friday, Mon to Thu look ahead.
    friday = local.date() + timedelta(days=4 - local.weekday())
    start = datetime.combine(friday, time(0), tzinfo=zone)
    end = datetime.combine(friday + timedelta(days=3), time(0), tzinfo=zone)
    return start.astimezone(UTC), end.astimezone(UTC)


def race_week_window(
    now: datetime, tz: str = "America/New_York", days: int = 7
) -> tuple[datetime, datetime]:
    """From the latest Friday 00:00 local time on or before `now`, for `days` days (UTC).

    With the default week length the window always contains `now`, so a race is always open.
    """
    zone = ZoneInfo(tz)
    local = now.astimezone(zone)
    # Friday is weekday 4: step back 0 to 6 days to reach it.
    friday = local.date() - timedelta(days=(local.weekday() - 4) % 7)
    start = datetime.combine(friday, time(0), tzinfo=zone)
    end = datetime.combine(friday + timedelta(days=days), time(0), tzinfo=zone)
    return start.astimezone(UTC), end.astimezone(UTC)


def _slug(window_start: datetime) -> str:
    local = window_start.astimezone(ZoneInfo("America/New_York"))
    return f"dog-5k-{local.date().isoformat()}"


def _race_fields(window: tuple[datetime, datetime]) -> dict[str, object]:
    zone = ZoneInfo("America/New_York")
    first = window[0].astimezone(zone).date()
    last = window[1].astimezone(zone).date() - timedelta(days=1)
    return {
        "title": f"Dog 5K, {first:%b} {first.day} to {last:%b} {last.day}",
        "distance_m": RACE_DISTANCE_M,
        "window_start": window[0],
        "window_end": window[1],
        "medal_name": f"{first:%B} 5K Medal",
    }


def _ensure_race(db: Session, window: tuple[datetime, datetime]) -> Race:
    """Get or create the race for a window. An existing race is never modified: its window is
    what the runs (seeded and sandbox) were judged against."""
    slug = _slug(window[0])
    race = db.scalars(select(Race).where(Race.slug == slug)).first()
    if race is None:
        race = Race(slug=slug, **_race_fields(window))
        db.add(race)
        db.flush()
    return race


def _months_back(local_start: date, n: int) -> tuple[int, int]:
    index = local_start.year * 12 + (local_start.month - 1) - n
    return index // 12, index % 12 + 1


def _past_windows(open_window: tuple[datetime, datetime]) -> list[tuple[datetime, datetime]]:
    """The weekend containing the 15th of each of the previous three months."""
    zone = ZoneInfo("America/New_York")
    local = open_window[0].astimezone(zone).date()
    windows = []
    for n in range(1, PAST_RACES + 1):
        year, month = _months_back(local, n)
        mid = datetime(year, month, 15, 12, 0, tzinfo=zone)
        windows.append(weekend_window(mid))
    return windows


def _upsert_dogs(db: Session, now: datetime) -> list[Dog]:
    on = now.astimezone(UTC).date()
    dogs: list[Dog] = []
    names = iter(DOG_NAMES)
    for d, division in enumerate(Division):
        for i, (breed, weight) in enumerate(_DOGS[division]):
            name = next(names)
            age = _AGES[(i + d) % len(_AGES)]
            birthdate = date(on.year - age, 1 + (i * 5) % 12, 1 + (i * 7) % 28)
            dog = db.scalars(
                select(Dog).where(
                    Dog.name == name, Dog.sandbox_id.is_(None), Dog.is_demo_persona.is_(False)
                )
            ).first()
            if dog is None:
                dog = Dog(name=name, sandbox_id=None, is_demo_persona=False)
                db.add(dog)
            dog.breed, dog.weight_lb, dog.birthdate = breed, float(weight), birthdate
            dogs.append(dog)
    db.flush()
    return dogs


def _upsert_persona(db: Session) -> None:
    persona = db.scalars(
        select(Dog).where(Dog.is_demo_persona.is_(True), Dog.sandbox_id.is_(None))
    ).first()
    if persona is None:
        persona = Dog(sandbox_id=None, is_demo_persona=True)
        db.add(persona)
    persona.name = PERSONA_NAME
    persona.breed = PERSONA_BREED
    persona.weight_lb = PERSONA_WEIGHT_LB
    persona.birthdate = PERSONA_BIRTHDATE
    db.flush()


# Longest seeded run: the slowest pace over the longest distance, plus a minute of slack.
_MAX_RUN_S = max(high for _, high in _PACE_S_PER_KM.values()) * (RACE_DISTANCE_M + 140) // 1000 + 60


def _seed_runs(db: Session, race: Race, dogs: list[Dog], rng: random.Random, now: datetime) -> None:
    """Shared runs for a race, all finished by `now`.

    Each dog's run is drawn from `rng` whether or not it is stored, so the plan for a race is
    the same on every call. A dog already in the race is skipped (rows are never changed), and
    a run that would not have finished by `now` is left out; a later call can add it.
    """
    taking_part = [d for d in dogs if rng.random() < 0.7]
    flagged = {d.id for d in rng.sample(taking_part, 3)}
    existing = set(db.scalars(select(Run.dog_id).where(Run.race_id == race.id)))
    on = race.window_start.astimezone(UTC).date()
    # Runs start inside the window and finish by its end and by `now`.
    latest_finish = min(race.window_end, now)
    in_progress = race.window_end > now
    for dog in taking_part:
        division = size_division(dog.weight_lb)
        low, high = _PACE_S_PER_KM[division]
        distance_m = RACE_DISTANCE_M + rng.randint(0, 140)
        elapsed_s = round(rng.randint(low, high) * distance_m / 1000)
        day_offset = timedelta(days=1, hours=rng.randint(9, 17), minutes=rng.randint(0, 59))
        share = rng.random()
        is_flagged = dog.id in flagged
        if is_flagged:
            elapsed_s = round(distance_m / 8.5)  # faster than a dog can sustain
        if dog.id in existing:
            continue
        if in_progress:
            # Spread starts over the part of the window that has passed.
            room = (latest_finish - race.window_start).total_seconds() - _MAX_RUN_S
            if room < 0:
                continue
            started_at = race.window_start + timedelta(seconds=round(room * share))
        else:
            started_at = race.window_start + day_offset
        finished_at = started_at + timedelta(seconds=elapsed_s)
        if finished_at > latest_finish:
            continue
        db.add(
            Run(
                sandbox_id=None,
                race_id=race.id,
                dog_id=dog.id,
                division=division.value,
                senior=is_senior(dog.birthdate, on),
                breed=dog.breed,
                started_at=started_at,
                finished_at=finished_at,
                points=[],
                distance_m=distance_m,
                elapsed_s=elapsed_s,
                status="flagged" if is_flagged else "ranked",
                flags=["too_fast"] if is_flagged else [],
            )
        )
    db.flush()


def _races_without_shared_runs(db: Session, now: datetime) -> list[Race]:
    has_runs = select(Run.id).where(Run.race_id == Race.id, Run.sandbox_id.is_(None)).exists()
    return list(
        db.scalars(
            select(Race).where(Race.window_end <= now, ~has_runs).order_by(Race.window_start)
        )
    )


def build_seed(session: Session, now: datetime) -> None:
    """Create or refresh the seed data. Safe to run repeatedly."""
    for slug, title, goal_m in CHALLENGES:
        challenge = session.scalars(select(Challenge).where(Challenge.slug == slug)).first()
        if challenge is None:
            session.add(Challenge(slug=slug, title=title, goal_m=goal_m))
        else:
            challenge.title, challenge.goal_m = title, goal_m
    session.flush()

    open_window = race_week_window(now)
    dogs = _upsert_dogs(session, now)
    open_race = _ensure_race(session, open_window)
    races = [open_race, *(_ensure_race(session, w) for w in _past_windows(open_window))]
    # Any other past race with no shared runs yet (an earlier open race, say) is backfilled.
    seen = {r.id for r in races}
    races += [r for r in _races_without_shared_runs(session, now) if r.id not in seen]
    for race in races:
        _seed_runs(session, race, dogs, random.Random(race.slug), now)  # noqa: S311
    _upsert_persona(session)
