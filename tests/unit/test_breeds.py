from paw_medals.domain.breeds import BREEDS, MIXED_BREED, is_known_breed


def test_breeds_include_mixed_and_are_unique() -> None:
    assert "Mixed breed" in BREEDS
    assert MIXED_BREED == "Mixed breed"
    assert len(set(BREEDS)) == len(BREEDS)
    assert is_known_breed("beagle") is True
    assert is_known_breed("Beagel") is False
