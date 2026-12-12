"""Add user profile fields and notification preferences

Revision ID: 0007_user_profile_and_prefs
Revises: 0006_manual_reminder_idempotency
Create Date: 2026-12-12
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0007_user_profile_and_prefs"
down_revision: Union[str, None] = "0006_manual_reminder_idempotency"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("phone", sa.String(length=32), nullable=True))
    op.add_column("users", sa.Column("upi_id", sa.String(length=120), nullable=True))
    op.add_column(
        "users",
        sa.Column(
            "in_app_reminders_enabled",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
    )
    op.add_column(
        "users",
        sa.Column(
            "payment_updates_enabled",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
    )


def downgrade() -> None:
    op.drop_column("users", "payment_updates_enabled")
    op.drop_column("users", "in_app_reminders_enabled")
    op.drop_column("users", "upi_id")
    op.drop_column("users", "phone")
