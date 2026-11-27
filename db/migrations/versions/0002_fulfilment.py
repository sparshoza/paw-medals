"""simulated fulfilment: shipped_at on enrollments and runs

Revision ID: 0002
Revises: 0001
"""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for table in ("enrollments", "runs"):
        op.add_column(table, sa.Column("shipped_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    for table in ("runs", "enrollments"):
        op.drop_column(table, "shipped_at")
