"""Run rules: point storage and the finish decision."""

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from paw_medals.domain.tracks import TrackPoint, normalize, validate_track

FLAG_MISSING_SELFIE = "missing-selfie"
SELFIE_GRACE = timedelta(hours=2)


def accept_until(window_end: datetime) -> datetime:
    """Latest moment a point or selfie may carry for a race."""
    return window_end + SELFIE_GRACE


def to_stored(points: Iterable[TrackPoint]) -> list[dict[str, Any]]:
    return [{"t": p.t.astimezone(UTC).isoformat(), "lat": p.lat, "lon": p.lon} for p in points]


def from_stored(rows: Iterable[dict[str, Any]]) -> list[TrackPoint]:
    return [
        TrackPoint(t=datetime.fromisoformat(r["t"]), lat=float(r["lat"]), lon=float(r["lon"]))
        for r in rows
    ]


def merge_points(
    stored: Iterable[dict[str, Any]], incoming: Iterable[TrackPoint]
) -> list[dict[str, Any]]:
    """Stored points win ties, so resending a batch changes nothing."""
    return to_stored(normalize([*from_stored(stored), *incoming]))


@dataclass(frozen=True)
class Verdict:
    status: str
    distance_m: int
    elapsed_s: int
    flags: list[str]


def judge(
    points: Sequence[TrackPoint], required_distance_m: int, has_both_selfies: bool
) -> Verdict:
    result = validate_track(points, required_distance_m)
    flags = {f.value for f in result.flags}
    if not has_both_selfies:
        flags.add(FLAG_MISSING_SELFIE)
    flags_sorted = sorted(flags)
    return Verdict(
        status="flagged" if flags_sorted else "ranked",
        distance_m=result.distance_m,
        elapsed_s=result.elapsed_s,
        flags=flags_sorted,
    )
