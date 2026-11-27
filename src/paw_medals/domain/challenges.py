"""Challenge rules: the daily credit cap and stamps."""

DAILY_CAP_M = 16093  # 10 miles per dog per day
FLAG_SINGLE_MANUAL_M = 12875  # 8 miles; a single manual walk beyond this is flagged
STAMP_M = 16093


def credit_for(new_distance_m: int, already_credited_today_m: int) -> int:
    """Distance that still counts toward today's cap."""
    return min(new_distance_m, max(0, DAILY_CAP_M - already_credited_today_m))


def stamps_for(meters: int) -> int:
    return meters // STAMP_M
