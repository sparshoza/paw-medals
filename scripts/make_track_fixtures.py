"""Generate deterministic GPS track fixtures under fixtures/tracks/.

Run: python scripts/make_track_fixtures.py
"""

import json
import math
import random
from datetime import UTC, datetime, timedelta
from pathlib import Path

START = datetime(2026, 11, 21, 14, 0, tzinfo=UTC)
ORIGIN_LAT, ORIGIN_LON = 51.5, -0.12
M_PER_DEG_LAT = 111_194.9
OUT = Path(__file__).resolve().parent.parent / "fixtures" / "tracks"

Point = tuple[float, float, float]  # seconds since start, east_m, north_m


def walk(
    seed: int,
    total_m: float,
    step_s: int,
    speed: tuple[float, float],
    jump_at: int | None = None,
    gap_at: int | None = None,
) -> list[Point]:
    """Walk with drifting heading; speeds vary in `speed`, then scale to total_m."""
    rng = random.Random(seed)  # noqa: S311
    speeds: list[float] = []
    covered = 0.0
    while covered < total_m:
        v = rng.uniform(*speed)
        speeds.append(v)
        covered += v * step_s
    scale = total_m / covered
    heading = rng.uniform(0, math.tau)
    t, x, y = 0.0, 0.0, 0.0
    pts: list[Point] = [(t, x, y)]
    for i, v in enumerate(speeds, start=1):
        heading += rng.uniform(-0.15, 0.15)
        d = v * scale * step_s
        if gap_at is not None and i == gap_at:
            t += 90 - step_s  # a 90 s hole: skip points while still moving
            d = v * scale * 90
        t += step_s
        x += d * math.sin(heading)
        y += d * math.cos(heading)
        if jump_at is not None and i == jump_at:
            y += 150.0  # 150 m in one step: teleport
        pts.append((t, x, y))
    return pts


def to_json(pts: list[Point]) -> dict[str, list[dict[str, object]]]:
    m_per_deg_lon = M_PER_DEG_LAT * math.cos(math.radians(ORIGIN_LAT))
    return {
        "points": [
            {
                "t": (START + timedelta(seconds=t)).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "lat": round(ORIGIN_LAT + y / M_PER_DEG_LAT, 7),
                "lon": round(ORIGIN_LON + x / m_per_deg_lon, 7),
            }
            for t, x, y in pts
        ]
    }


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    tracks = {
        # ~5050 m, a point every 4 s, about 2.5 m/s
        "good_5k": walk(1, 5050, 4, (2.0, 3.0)),
        # 7 m/s average (above 6), every segment below 12 m/s
        "too_fast": walk(2, 8400, 3, (6.8, 7.2)),
        # one 150 m jump in a single 4 s step
        "teleport": walk(3, 5050, 4, (2.0, 3.0), jump_at=300),
        # a 90 s hole in an otherwise normal walk
        "gap": walk(4, 5050, 4, (2.0, 3.0), gap_at=200),
        # 3000 m, validated against a 5000 m requirement
        "short": walk(5, 3000, 4, (2.0, 3.0)),
        # a point every 40 s (1.5 per minute), never a gap over 60 s
        "sparse": walk(6, 5050, 40, (2.0, 3.0)),
    }
    for name, pts in tracks.items():
        (OUT / f"{name}.json").write_text(
            json.dumps(to_json(pts), indent=1) + "\n", encoding="utf-8"
        )
        print(f"{name}: {len(pts)} points")


if __name__ == "__main__":
    main()
