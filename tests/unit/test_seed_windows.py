from datetime import UTC, datetime

from paw_medals.seed.build import weekend_window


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
