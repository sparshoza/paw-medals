import re
from pathlib import Path

from paw_medals.domain.divisions import Division
from paw_medals.routes.selfies import CANNED_DIR, DEMO_SELFIE_BY_DIVISION


def test_every_division_has_its_own_demo_selfie() -> None:
    assert set(DEMO_SELFIE_BY_DIVISION) == {d.value for d in Division}
    assert len(set(DEMO_SELFIE_BY_DIVISION.values())) == len(Division)


def test_every_mapped_selfie_ships_with_the_package() -> None:
    for name in DEMO_SELFIE_BY_DIVISION.values():
        assert (Path(CANNED_DIR) / name).is_file(), name


def test_the_mapping_matches_the_audit_ruling() -> None:
    assert DEMO_SELFIE_BY_DIVISION == {
        "toy": "walk-3.png",
        "small": "walk-5.png",
        "medium": "walk-1.png",
        "large": "walk-2.png",
        "giant": "walk-4.png",
    }


APP_MAPPING = Path(__file__).resolve().parents[2] / "mobile/src/features/demoSelfies.ts"
_REQUIRE = re.compile(r'^\s*(\w+): require\("\.\./\.\./assets/demo-selfies/([\w.-]+)"\),$', re.M)


def test_the_app_bundles_the_same_selfie_for_each_division() -> None:
    """The app shows the picture the server attaches: one mapping on each side, kept equal."""
    bundled = dict(_REQUIRE.findall(APP_MAPPING.read_text("utf-8")))
    assert bundled == DEMO_SELFIE_BY_DIVISION
    assets = APP_MAPPING.parents[2] / "assets" / "demo-selfies"
    for name in bundled.values():
        assert (assets / name).is_file(), name
