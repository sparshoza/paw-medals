import importlib.util
import json
from pathlib import Path
from types import ModuleType

import pytest

from paw_medals.domain.breeds import BREEDS
from paw_medals.main import create_app

ROOT = Path(__file__).resolve().parents[2]
APP = ROOT / "mobile"
TRACKS = ("good_5k", "teleport", "too_fast", "gap", "short", "sparse")


def _load_export() -> ModuleType:
    spec = importlib.util.spec_from_file_location(
        "export_app_data", ROOT / "scripts" / "export_app_data.py"
    )
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_breeds_json_matches_server() -> None:
    assert json.loads((APP / "src/data/breeds.json").read_text("utf-8")) == list(BREEDS)


def test_openapi_json_is_current() -> None:
    assert json.loads((APP / "openapi.json").read_text("utf-8")) == create_app([]).openapi()


@pytest.mark.parametrize("name", TRACKS)
def test_track_copies_match_fixtures(name: str) -> None:
    copy = json.loads((APP / f"src/data/tracks/{name}.json").read_text("utf-8"))
    source = json.loads((ROOT / f"fixtures/tracks/{name}.json").read_text("utf-8"))
    assert copy == source


@pytest.mark.parametrize("n", [1, 2, 3, 4, 5])
def test_demo_selfies_match_seed(n: int) -> None:
    seed = ROOT / f"src/paw_medals/seed/selfies/walk-{n}.png"
    assert (APP / f"assets/demo-selfies/walk-{n}.png").read_bytes() == seed.read_bytes()


def test_benchmark_line_matches_doc() -> None:
    export = _load_export()
    expected = export.parse_benchmark((ROOT / "docs/benchmarks.md").read_text("utf-8"))
    assert json.loads((APP / "src/data/benchmark.json").read_text("utf-8")) == expected
    assert expected == {"points_per_track": "2,021", "p50_ms": 1.447, "cpu": "Intel Core i7-12700H"}


def test_export_check_passes_when_current() -> None:
    assert _load_export().main(check=True) == 0
