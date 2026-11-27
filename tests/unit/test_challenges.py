from paw_medals.domain.challenges import DAILY_CAP_M, FLAG_SINGLE_MANUAL_M, credit_for


def test_credit_for_caps_daily_total() -> None:
    assert credit_for(5000, 0) == 5000
    assert credit_for(5000, 14000) == 2093
    assert credit_for(5000, 16093) == 0


def test_credit_for_never_negative_when_already_over_cap() -> None:
    assert credit_for(5000, 20000) == 0


def test_constants() -> None:
    assert (DAILY_CAP_M, FLAG_SINGLE_MANUAL_M) == (16093, 12875)
