"""Benchmark validate_track on synthetic 5K tracks.

Run: python -m uv run python bench/track_validation.py
Generation is untimed; only validate_track() is measured. It normalizes internally,
which is what the API does, so normalize() is not called separately.
Raw per-track timings go to bench/results/ (gitignored).
"""

import json
import platform
import statistics
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

# Make src/ and scripts/ importable when run as a plain script.
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(ROOT / "scripts"))

from make_track_fixtures import to_json, walk  # noqa: E402

from paw_medals.domain.tracks import TrackPoint, validate_track  # noqa: E402

N_TRACKS = 1000
TOTAL_M = 5050.0  # a 5K walk with a little margin over 5000 m
STEP_S = 1  # one point per second
SPEED = (2.0, 3.0)
REQUIRED_M = 5000
SEED_BASE = 20_000
RESULTS = ROOT / "bench" / "results"


def make_track(seed: int) -> list[TrackPoint]:
    raw = to_json(walk(seed, TOTAL_M, STEP_S, SPEED))["points"]
    return [
        TrackPoint(
            t=datetime.fromisoformat(str(p["t"])),
            lat=float(p["lat"]),  # type: ignore[arg-type]
            lon=float(p["lon"]),  # type: ignore[arg-type]
        )
        for p in raw
    ]


def percentile(sorted_vals: list[float], q: float) -> float:
    idx = min(len(sorted_vals) - 1, round(q * (len(sorted_vals) - 1)))
    return sorted_vals[idx]


def main() -> None:
    tracks = [make_track(SEED_BASE + i) for i in range(N_TRACKS)]
    total_points = sum(len(t) for t in tracks)

    validate_track(tracks[0], REQUIRED_M)

    times_ms: list[float] = []
    flagged = 0
    wall0 = time.perf_counter()
    for pts in tracks:
        t0 = time.perf_counter()
        result = validate_track(pts, REQUIRED_M)
        times_ms.append((time.perf_counter() - t0) * 1000)
        flagged += 0 if result.ok else 1
    wall = time.perf_counter() - wall0

    ordered = sorted(times_ms)
    summary = {
        "python": platform.python_version(),
        "platform": platform.platform(),
        "processor": platform.processor(),
        "tracks": N_TRACKS,
        "points_per_track_mean": total_points / N_TRACKS,
        "total_points": total_points,
        "seed_base": SEED_BASE,
        "tracks_flagged": flagged,
        "wall_s": wall,
        "points_per_s": total_points / wall,
        "p50_ms": percentile(ordered, 0.50),
        "p95_ms": percentile(ordered, 0.95),
        "mean_ms": statistics.fmean(times_ms),
    }
    RESULTS.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    (RESULTS / f"track_validation_{stamp}.json").write_text(
        json.dumps({"summary": summary, "per_track_ms": times_ms}, indent=1) + "\n",
        encoding="utf-8",
    )

    print(f"python {summary['python']} on {summary['platform']}")
    print(f"tracks: {N_TRACKS}, points per track: ~{total_points / N_TRACKS:.0f} (1 per second)")
    print(f"total points: {total_points}")
    print(f"tracks flagged: {flagged}")
    print(f"wall time: {wall:.3f} s")
    print(f"points per second: {summary['points_per_s']:,.0f}")
    print(f"per track p50: {summary['p50_ms']:.3f} ms, p95: {summary['p95_ms']:.3f} ms")


if __name__ == "__main__":
    main()
