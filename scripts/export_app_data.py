"""Export server-owned data into the Expo app so the two never drift.

Run `python -m uv run python scripts/export_app_data.py` to write the files, or add
`--check` to exit 1 naming every file that is stale.
"""

import argparse
import json
import re
import sys
from pathlib import Path

from paw_medals.domain.breeds import BREEDS
from paw_medals.main import create_app

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "mobile"
TRACK_NAMES = ("good_5k", "teleport", "too_fast", "gap", "short", "sparse")
SELFIE_COUNT = 5


def parse_benchmark(text: str) -> dict[str, object]:
    p50 = re.search(r"per track p50:\s*([\d.]+)\s*ms", text)
    points = re.search(r"about\s+([\d,]+)\s+points each", text)
    cpu = re.search(r"^-\s*Hardware:\s*(.+?)\s+\(", text, re.MULTILINE)
    if p50 is None or points is None or cpu is None:
        raise ValueError("docs/benchmarks.md is missing the p50, points or hardware line")
    return {"points_per_track": points.group(1), "p50_ms": float(p50.group(1)), "cpu": cpu.group(1)}


def _json_bytes(value: object) -> bytes:
    return (json.dumps(value, indent=2, ensure_ascii=False) + "\n").encode("utf-8")


def _normalise(data: bytes) -> bytes:
    return data.replace(b"\r\n", b"\n")


def expected_files() -> dict[Path, bytes]:
    files: dict[Path, bytes] = {
        APP / "openapi.json": _json_bytes(create_app([]).openapi()),
        APP / "src/data/breeds.json": _json_bytes(list(BREEDS)),
        APP / "src/data/benchmark.json": _json_bytes(
            parse_benchmark((ROOT / "docs/benchmarks.md").read_text("utf-8"))
        ),
    }
    for name in TRACK_NAMES:
        source = json.loads((ROOT / "fixtures/tracks" / f"{name}.json").read_text("utf-8"))
        files[APP / "src/data/tracks" / f"{name}.json"] = _json_bytes(source)
    for n in range(1, SELFIE_COUNT + 1):
        seed = ROOT / "src/paw_medals/seed/selfies" / f"walk-{n}.png"
        files[APP / "assets/demo-selfies" / f"walk-{n}.png"] = seed.read_bytes()
    return files


def main(check: bool) -> int:
    stale: list[Path] = []
    for path, data in expected_files().items():
        current = _normalise(path.read_bytes()) if path.exists() else None
        if current == _normalise(data):
            continue
        stale.append(path)
        if not check:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
    if check and stale:
        for path in stale:
            print(f"stale: {path.relative_to(ROOT).as_posix()}", file=sys.stderr)
        print("Run: python -m uv run python scripts/export_app_data.py", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="exit 1 when a file is stale")
    sys.exit(main(parser.parse_args().check))
