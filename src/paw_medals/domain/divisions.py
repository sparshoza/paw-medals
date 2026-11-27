from datetime import date
from enum import StrEnum

SENIOR_AGE_YEARS = 8


class Division(StrEnum):
    TOY = "toy"
    SMALL = "small"
    MEDIUM = "medium"
    LARGE = "large"
    GIANT = "giant"


def size_division(weight_lb: float) -> Division:
    """Map a dog's weight in pounds to a size division (lower bound inclusive)."""
    if weight_lb <= 0:
        raise ValueError("weight_lb must be positive")
    if weight_lb < 10:
        return Division.TOY
    if weight_lb < 25:
        return Division.SMALL
    if weight_lb < 50:
        return Division.MEDIUM
    if weight_lb <= 90:
        return Division.LARGE
    return Division.GIANT


def is_senior(birthdate: date, on: date) -> bool:
    """True once the dog has reached its eighth birthday on the given date."""
    years = on.year - birthdate.year
    if (on.month, on.day) < (birthdate.month, birthdate.day):
        years -= 1
    return years >= SENIOR_AGE_YEARS
