"""Leaderboard ranking and badge rules (pure, no I/O)."""

import uuid
from collections.abc import Sequence
from dataclasses import dataclass

from paw_medals.domain.divisions import Division

PODIUM_PLACES = 3


@dataclass(frozen=True)
class RankedRun:
    run_id: uuid.UUID
    dog_name: str
    breed: str
    division: Division
    senior: bool
    elapsed_s: int


def rank(runs: Sequence[RankedRun]) -> list[tuple[int, RankedRun]]:
    """Order by elapsed time; ties share a rank and the next rank skips (1, 2, 2, 4)."""
    ordered = sorted(runs, key=lambda r: r.elapsed_s)
    result: list[tuple[int, RankedRun]] = []
    for index, run in enumerate(ordered):
        if index > 0 and run.elapsed_s == ordered[index - 1].elapsed_s:
            place = result[-1][0]
        else:
            place = index + 1
        result.append((place, run))
    return result


def podium(
    runs: Sequence[RankedRun], division: Division | None, senior: bool = False
) -> list[tuple[int, RankedRun]]:
    """Top three places of the senior board, a division board, or overall (division None)."""
    if senior:
        pool = [r for r in runs if r.senior]
    elif division is not None:
        pool = [r for r in runs if r.division == division]
    else:
        pool = list(runs)
    return [(place, run) for place, run in rank(pool) if place <= PODIUM_PLACES]


def best_in_breed(runs: Sequence[RankedRun]) -> dict[str, RankedRun]:
    """Fastest run per breed; on a tie the earlier run in the given order wins."""
    best: dict[str, RankedRun] = {}
    for run in runs:
        current = best.get(run.breed)
        if current is None or run.elapsed_s < current.elapsed_s:
            best[run.breed] = run
    return best
