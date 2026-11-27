from datetime import UTC, datetime

from paw_medals.seed.build import race_week_window, weekend_window


def test_weekend_window_from_wednesday_is_next_weekend() -> None:
    start, end = weekend_window(datetime(2026, 11, 25, 15, 0, tzinfo=UTC))
    assert start == datetime(2026, 11, 27, 5, 0, tzinfo=UTC)  # Friday 00:00 EST
    assert end == datetime(2026, 11, 30, 5, 0, tzinfo=UTC)  # Monday 00:00 EST


def test_weekend_window_from_saturday_contains_now() -> None:
    now = datetime(2026, 11, 28, 18, 0, tzinfo=UTC)
    start, end = weekend_window(now)
    assert start == datetime(2026, 11, 27, 5, 0, tzinfo=UTC)
    assert start <= now < end


def test_weekend_window_across_dst_change() -> None:
    # Clocks go back on 2026-11-01: Friday is still EDT (UTC-4), Monday is EST (UTC-5).
    start, end = weekend_window(datetime(2026, 10, 31, 12, 0, tzinfo=UTC))
    assert start == datetime(2026, 10, 30, 4, 0, tzinfo=UTC)
    assert end == datetime(2026, 11, 2, 5, 0, tzinfo=UTC)


def test_race_week_window_from_wednesday_contains_now() -> None:
    now = datetime(2026, 11, 25, 15, 0, tzinfo=UTC)
    start, end = race_week_window(now)
    assert start == datetime(2026, 11, 20, 5, 0, tzinfo=UTC)  # Friday 00:00 EST
    assert end == datetime(2026, 11, 27, 5, 0, tzinfo=UTC)  # next Friday 00:00 EST
    assert start <= now < end


def test_race_week_window_from_saturday_contains_now() -> None:
    now = datetime(2026, 11, 28, 18, 0, tzinfo=UTC)
    start, end = race_week_window(now)
    assert (start, end) == (
        datetime(2026, 11, 27, 5, 0, tzinfo=UTC),
        datetime(2026, 12, 4, 5, 0, tzinfo=UTC),
    )


def test_race_week_window_late_thursday_local_is_previous_week() -> None:
    # 03:00 UTC Friday is still Thursday 22:00 in New York.
    start, end = race_week_window(datetime(2026, 11, 27, 3, 0, tzinfo=UTC))
    assert start == datetime(2026, 11, 20, 5, 0, tzinfo=UTC)
    assert end == datetime(2026, 11, 27, 5, 0, tzinfo=UTC)


def test_race_week_window_at_friday_midnight_starts_new_week() -> None:
    now = datetime(2026, 11, 27, 5, 0, tzinfo=UTC)
    assert race_week_window(now)[0] == now


def test_race_week_window_across_dst_change_and_custom_length() -> None:
    start, end = race_week_window(datetime(2026, 10, 31, 12, 0, tzinfo=UTC))
    assert start == datetime(2026, 10, 30, 4, 0, tzinfo=UTC)  # EDT
    assert end == datetime(2026, 11, 6, 5, 0, tzinfo=UTC)  # EST
    _, short_end = race_week_window(datetime(2026, 10, 31, 12, 0, tzinfo=UTC), days=3)
    assert short_end == datetime(2026, 11, 2, 5, 0, tzinfo=UTC)
