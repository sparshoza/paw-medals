import json
import random
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from paw_medals.domain.tracks import (
    TrackFlag,
    TrackPoint,
    haversine_m,
    normalize,
    validate_track,
)

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "tracks"


def load_track(name: str) -> list[TrackPoint]:
    data = json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))
    return [
        TrackPoint(t=datetime.fromisoformat(p["t"]), lat=p["lat"], lon=p["lon"])
        for p in data["points"]
    ]


def test_good_5k_passes() -> None:
    result = validate_track(load_track("good_5k"), required_distance_m=None)
    assert result.ok
    assert result.flags == frozenset()
    assert abs(result.distance_m - 5050) <= 5050 * 0.02


@pytest.mark.parametrize(
    ("name", "required", "flag"),
    [
        ("too_fast", None, TrackFlag.TOO_FAST),
        ("teleport", None, TrackFlag.TELEPORT),
        ("gap", None, TrackFlag.GAP),
        ("short", 5000, TrackFlag.TOO_SHORT),
        ("sparse", None, TrackFlag.TOO_FEW_POINTS),
    ],
)
def test_bad_fixture_trips_exactly_its_flag(
    name: str, required: int | None, flag: TrackFlag
) -> None:
    result = validate_track(load_track(name), required_distance_m=required)
    assert result.flags == frozenset({flag})
    assert not result.ok


def _pt(sec: int, lat: float = 51.5, lon: float = -0.12) -> TrackPoint:
    return TrackPoint(
        t=datetime(2026, 11, 21, 14, 0, tzinfo=UTC) + timedelta(seconds=sec), lat=lat, lon=lon
    )


def test_normalize_sorts_and_dedupes() -> None:
    pts = [_pt(i * 4, lat=51.5 + i * 0.0001) for i in range(10)]
    dup = pts[3]  # exact duplicate
    repeated_ts = _pt(20, lat=52.0)  # same timestamp as pts[5], different position
    messy = [*pts, dup, repeated_ts]
    random.Random(1).shuffle(messy)
    out = normalize(messy)
    assert len(out) == len(messy) - 2
    assert [p.t for p in out] == sorted(p.t for p in out)
    assert len({p.t for p in out}) == len(out)


def test_resent_points_do_not_change_result() -> None:
    pts = load_track("good_5k")
    assert validate_track(pts + pts[10:20], None) == validate_track(normalize(pts), None)
    assert validate_track(pts + pts[10:20], None) == validate_track(pts, None)


def test_haversine_known_distance() -> None:
    a = _pt(0, lat=51.5)
    b = _pt(1, lat=51.51)
    assert haversine_m(a, b) == pytest.approx(1111.9, abs=1.0)


def test_empty_and_single_point() -> None:
    for pts in ([], [_pt(0)]):
        result = validate_track(pts, required_distance_m=None)
        assert result.distance_m == 0
        assert result.flags == frozenset({TrackFlag.TOO_FEW_POINTS})
        with_req = validate_track(pts, required_distance_m=5000)
        assert with_req.flags == frozenset({TrackFlag.TOO_FEW_POINTS, TrackFlag.TOO_SHORT})
