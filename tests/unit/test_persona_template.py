from paw_medals.domain.challenges import DAILY_CAP_M
from paw_medals.sandbox.service import PERSONA_CHALLENGE_SLUG, PERSONA_WALKS


def test_persona_walks_total_62_4_miles_on_the_100_mile_challenge() -> None:
    assert PERSONA_CHALLENGE_SLUG == "miles-100"
    assert sum(metres for _, metres in PERSONA_WALKS) == 100423
    days = [d for d, _ in PERSONA_WALKS]
    assert len(set(days)) == len(days) and min(days) >= 1
    assert all(metres <= DAILY_CAP_M for _, metres in PERSONA_WALKS)
