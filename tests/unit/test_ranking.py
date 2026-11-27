import uuid

from paw_medals.domain.divisions import Division
from paw_medals.domain.ranking import RankedRun, best_in_breed, podium, rank


def make(
    elapsed_s: int,
    division: Division = Division.MEDIUM,
    breed: str = "Beagle",
    senior: bool = False,
    name: str = "Dog",
) -> RankedRun:
    return RankedRun(uuid.uuid4(), name, breed, division, senior, elapsed_s)


def test_rank_ties_share_rank() -> None:
    runs = [make(300), make(100), make(100), make(200)]
    assert [r for r, _ in rank(runs)] == [1, 1, 3, 4]
    runs = [make(100), make(200), make(200), make(300)]
    assert [r for r, _ in rank(runs)] == [1, 2, 2, 4]


def test_overall_is_raw_time() -> None:
    toy = make(500, Division.TOY)
    large = make(400, Division.LARGE)
    ranked = rank([toy, large])
    assert [(r, x) for r, x in ranked] == [(1, large), (2, toy)]


def test_senior_board_only_seniors() -> None:
    old = make(500, senior=True)
    young = make(100)
    result = podium([old, young], None, senior=True)
    assert result == [(1, old)]


def test_podium_division_and_cutoff() -> None:
    toys = [make(100 + i, Division.TOY) for i in range(5)]
    other = make(50, Division.LARGE)
    result = podium([*toys, other], Division.TOY)
    assert [r for r, _ in result] == [1, 2, 3]
    assert all(x.division is Division.TOY for _, x in result)


def test_podium_ties_extend_past_three() -> None:
    runs = [make(100), make(200), make(300), make(300)]
    assert [r for r, _ in podium(runs, None)] == [1, 2, 3, 3]


def test_best_in_breed_mixed_is_one_category() -> None:
    a = make(300, breed="Mixed breed")
    b = make(200, breed="Mixed breed")
    c = make(250, breed="Beagle")
    best = best_in_breed([a, b, c])
    assert best == {"Mixed breed": b, "Beagle": c}


def test_best_in_breed_tie_goes_to_earlier_finisher() -> None:
    first = make(200)
    second = make(200)
    assert best_in_breed([first, second])["Beagle"] is first
