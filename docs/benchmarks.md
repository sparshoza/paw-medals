# Benchmarks

Every number here is printed by a script in this repo. Re-run the command to reproduce.

## Track validation

Script: `bench/track_validation.py`. Times `validate_track` (which normalizes internally,
as the API does, then checks haversine distance, speed, gaps and point density) over
synthetic 5K walks from the fixture generator in `scripts/make_track_fixtures.py`.
Track generation is not timed.

- Command: `python -m uv run python bench/track_validation.py` (run from the repo root)
- Hardware: Intel Core i7-12700H (14 cores, 20 threads), 15.7 GB RAM, laptop
- OS: Windows 11 Pro (Windows-11-10.0.26200-SP0)
- Python: 3.12.3, single thread, pure Python, no geo library
- Workload: 1,000 tracks, about 2,021 points each (1 point per second, about 5,050 m),
  seeds 20000 to 20999, 2,021,329 points in total, 0 tracks flagged

Validation is what is benchmarked here, not the whole ingestion path: the timed call is
`validate_track` on a complete track. Merging points into stored JSON (`merge_points`) and the
HTTP and database work of `POST /runs/{id}/points` are not timed.

Three consecutive runs of the same command:

| Metric | Run 1 | Run 2 | Run 3 |
| --- | --- | --- | --- |
| Throughput (points per second) | 1,382,005 | 1,371,794 | 1,365,309 |
| Per track p50 | 1.447 ms | 1.447 ms | 1.461 ms |
| Per track p95 | 1.546 ms | 1.596 ms | 1.596 ms |
| Wall time (1,000 tracks) | 1.463 s | 1.473 s | 1.480 s |

Each run printed the same header (`python 3.12.3 on Windows-11-10.0.26200-SP0`, 1,000 tracks,
2,021,329 points, 0 tracks flagged). Output of run 1:

```
python 3.12.3 on Windows-11-10.0.26200-SP0
tracks: 1000, points per track: ~2021 (1 per second)
total points: 2021329
tracks flagged: 0
wall time: 1.463 s
points per second: 1,382,005
per track p50: 1.447 ms, p95: 1.546 ms
```

Raw per-track timings for each run are written to `bench/results/` (gitignored).
