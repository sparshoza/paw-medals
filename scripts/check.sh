#!/usr/bin/env bash
# Local gate: the same steps as CI. Run before every commit.
set -euo pipefail
cd "$(dirname "$0")/.."

python -m uv run ruff check
python -m uv run ruff format --check
python -m uv run mypy
python -m uv run python scripts/build_art.py --check
python -m uv run pytest

[ -d mobile/node_modules ] || (cd mobile && npm ci)
npm --prefix mobile run check
