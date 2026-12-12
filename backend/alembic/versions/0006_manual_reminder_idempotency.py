"""Add manual_reminder_requests table for retry-safe manual reminder idempotency

Revision ID: 0006_manual_reminder_idempotency
Revises: 0005_in_app_reminders
Create Date: 2026-12-11
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0006_manual_reminder_idempotency"
down_revision: Union[str, None] = "0005_in_app_reminders"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "manual_reminder_requests",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("group_id", sa.String(length=36), nullable=False),
        sa.Column("idempotency_key", sa.String(length=120), nullable=False),
        sa.Column("requested_by", sa.String(length=36), nullable=False),
        sa.Column("obligation_ids", sa.JSON(), nullable=False),
        sa.Column("sent_count", sa.Integer(), nullable=False),
        sa.Column("skipped_count", sa.Integer(), nullable=False),
        sa.Column("delivery_ids", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["group_id"], ["groups.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["requested_by"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("group_id", "idempotency_key", name="uq_manual_reminder_batch_key"),
    )
    op.create_index(
        op.f("ix_manual_reminder_requests_group_id"),
        "manual_reminder_requests",
        ["group_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_table("manual_reminder_requests")
