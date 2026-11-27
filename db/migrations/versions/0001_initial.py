"""initial schema

Revision ID: 0001
Revises:
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql as pg

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def _id() -> sa.Column[object]:
    return sa.Column("id", pg.UUID(as_uuid=True), primary_key=True)


def _created() -> sa.Column[object]:
    return sa.Column(
        "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )


def _sandbox(nullable: bool) -> sa.Column[object]:
    return sa.Column(
        "sandbox_id",
        pg.UUID(as_uuid=True),
        sa.ForeignKey("sandboxes.id", ondelete="CASCADE"),
        nullable=nullable,
    )


def upgrade() -> None:
    op.create_table(
        "sandboxes",
        _id(),
        _created(),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("write_count", sa.Integer, nullable=False),
        sa.Column("client_hash", sa.String(128), nullable=False),
    )
    op.create_index("ix_sandboxes_expires_at", "sandboxes", ["expires_at"])

    op.create_table(
        "dogs",
        _id(),
        _created(),
        _sandbox(True),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("breed", sa.String(120), nullable=False),
        sa.Column("weight_lb", sa.Float, nullable=False),
        sa.Column("birthdate", sa.Date, nullable=False),
        sa.Column("is_demo_persona", sa.Boolean, nullable=False),
    )
    op.create_index("ix_dogs_sandbox_id", "dogs", ["sandbox_id"])

    op.create_table(
        "challenges",
        _id(),
        _created(),
        sa.Column("slug", sa.String(80), nullable=False, unique=True),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("goal_m", sa.Integer, nullable=False),
    )

    op.create_table(
        "enrollments",
        _id(),
        _created(),
        _sandbox(False),
        sa.Column(
            "dog_id", pg.UUID(as_uuid=True), sa.ForeignKey("dogs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "challenge_id", pg.UUID(as_uuid=True), sa.ForeignKey("challenges.id"), nullable=False
        ),
        sa.Column("finished_at", sa.DateTime(timezone=True)),
        sa.Column("finish_selfie_id", pg.UUID(as_uuid=True)),
        sa.UniqueConstraint("dog_id", "challenge_id", name="uq_enrollment_dog_challenge"),
    )  # fmt: skip
    op.create_index("ix_enrollments_sandbox_id", "enrollments", ["sandbox_id"])
    op.create_index("ix_enrollments_dog_id", "enrollments", ["dog_id"])

    op.create_table(
        "walks",
        _id(),
        _created(),
        _sandbox(False),
        sa.Column(
            "dog_id", pg.UUID(as_uuid=True), sa.ForeignKey("dogs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("source", sa.String(16), nullable=False),
        sa.Column("distance_m", sa.Integer, nullable=False),
        sa.Column("credited_m", sa.Integer, nullable=False),
        sa.Column("walked_on", sa.Date, nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True)),
        sa.Column("flagged", sa.Boolean, nullable=False),
        sa.CheckConstraint("source IN ('manual', 'tracked')", name="ck_walk_source"),
    )  # fmt: skip
    op.create_index("ix_walks_sandbox_id", "walks", ["sandbox_id"])
    op.create_index("ix_walks_dog_id", "walks", ["dog_id"])

    op.create_table(
        "races",
        _id(),
        _created(),
        sa.Column("slug", sa.String(80), nullable=False, unique=True),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("distance_m", sa.Integer, nullable=False),
        sa.Column("window_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("window_end", sa.DateTime(timezone=True), nullable=False),
        sa.Column("medal_name", sa.String(120), nullable=False),
    )

    op.create_table(
        "runs",
        _id(),
        _created(),
        _sandbox(True),
        sa.Column("race_id", pg.UUID(as_uuid=True), sa.ForeignKey("races.id"), nullable=False),
        sa.Column(
            "dog_id", pg.UUID(as_uuid=True), sa.ForeignKey("dogs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("division", sa.String(16), nullable=False),
        sa.Column("senior", sa.Boolean, nullable=False),
        sa.Column("breed", sa.String(120), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True)),
        sa.Column("points", pg.JSONB, nullable=False),
        sa.Column("distance_m", sa.Integer),
        sa.Column("elapsed_s", sa.Integer),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("flags", pg.ARRAY(sa.Text), nullable=False),
        sa.UniqueConstraint("race_id", "dog_id", name="uq_run_race_dog"),
        sa.CheckConstraint("status IN ('open', 'ranked', 'flagged')", name="ck_run_status"),
    )  # fmt: skip
    op.create_index("ix_runs_sandbox_id", "runs", ["sandbox_id"])
    op.create_index("ix_runs_race_id", "runs", ["race_id"])

    op.create_table(
        "selfies",
        _id(),
        _created(),
        _sandbox(True),
        sa.Column("run_id", pg.UUID(as_uuid=True), sa.ForeignKey("runs.id", ondelete="CASCADE")),
        sa.Column(
            "enrollment_id",
            pg.UUID(as_uuid=True),
            sa.ForeignKey("enrollments.id", ondelete="CASCADE"),
        ),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("storage_key", sa.String(512), nullable=False),
        sa.Column("taken_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("kind IN ('start', 'finish')", name="ck_selfie_kind"),
    )
    op.create_index("ix_selfies_sandbox_id", "selfies", ["sandbox_id"])
    op.create_index("ix_selfies_run_id", "selfies", ["run_id"])
    op.create_index("ix_selfies_enrollment_id", "selfies", ["enrollment_id"])

    op.create_foreign_key(
        "fk_enrollment_selfie", "enrollments", "selfies", ["finish_selfie_id"], ["id"],
        ondelete="SET NULL",
    )  # fmt: skip


def downgrade() -> None:
    op.drop_constraint("fk_enrollment_selfie", "enrollments", type_="foreignkey")
    for table in ("selfies", "runs", "races", "walks", "enrollments", "challenges", "dogs"):
        op.drop_table(table)
    op.drop_table("sandboxes")
