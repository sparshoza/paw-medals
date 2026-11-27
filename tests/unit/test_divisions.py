from datetime import date

import pytest

from paw_medals.domain.divisions import Division, is_senior, size_division


@pytest.mark.parametrize(
    ("weight", "expected"),
    [
        (9.99, Division.TOY),
        (10, Division.SMALL),
        (24.99, Division.SMALL),
        (25, Division.MEDIUM),
        (49.99, Division.MEDIUM),
        (50, Division.LARGE),
        (90, Division.LARGE),
        (90.01, Division.GIANT),
    ],
)
def test_size_division_boundaries(weight: float, expected: Division) -> None:
    assert size_division(weight) == expected


@pytest.mark.parametrize("weight", [0, -3])
def test_size_division_rejects_non_positive(weight: float) -> None:
    with pytest.raises(ValueError):
        size_division(weight)


def test_is_senior_on_eighth_birthday() -> None:
    born = date(2018, 11, 21)
    assert is_senior(born, date(2026, 11, 21)) is True
    assert is_senior(born, date(2026, 11, 20)) is False


def test_is_senior_leap_day() -> None:
    born = date(2016, 2, 29)
    assert is_senior(born, date(2024, 2, 28)) is False
    assert is_senior(born, date(2024, 2, 29)) is True
    assert is_senior(born, date(2025, 3, 1)) is True
