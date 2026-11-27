# Benchmarks

Every number here is printed by a script in this repo. Re-run the command to reproduce.

## Track validation

Script: `bench/track_validation.py`. Times `normalize` plus `validate_track` (haversine
distance, speed, gap and point-density checks) over synthetic 5K walks from the fixture
generator in `scripts/make_track_fixtures.py`. Track generation is not timed.

- Command: `python -m uv run python bench/track_validation.py` (run from the repo root)
- Hardware: Intel Core i7-12700H (14 cores, 20 threads), 15.7 GB RAM, laptop
- OS: Windows 11 Pro (Windows-11-10.0.26200-SP0)
- Python: 3.12.3, single thread, pure Python, no geo library
- Workload: 1,000 tracks, about 2,021 points each (1 point per second, about 5,050 m),
  seeds 20000 to 20999, 2,021,329 points in total, 0 tracks flagged

| Metric | Result |
| --- | --- |
| Throughput | 1,232,764 points per second |
| Per track p50 | 1.618 ms |
| Per track p95 | 1.776 ms |
| Wall time (1,000 tracks) | 1.640 s |

Output of the run above:

```
python 3.12.3 on Windows-11-10.0.26200-SP0
tracks: 1000, points per track: ~2021 (1 per second)
total points: 2021329
tracks flagged: 0
wall time: 1.640 s
points per second: 1,232,764
per track p50: 1.618 ms, p95: 1.776 ms
```

Two further runs of the same command gave 1,217,499 to 1,230,997 points per second
(p50 1.620 to 1.632 ms), so expect about 1 to 2 percent run-to-run noise. Raw per-track
timings for each run are written to `bench/results/` (gitignored).
