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
