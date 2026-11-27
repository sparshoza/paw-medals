"""Load the synthetic seed data into DATABASE_URL (safe to run repeatedly).

Run: python scripts/seed.py
"""

from datetime import UTC, datetime

from paw_medals.db import session_scope
from paw_medals.seed.build import build_seed


def main() -> None:
    with session_scope() as session:
        build_seed(session, datetime.now(UTC))
    print("Seed data loaded.")  # noqa: T201


if __name__ == "__main__":
    main()
