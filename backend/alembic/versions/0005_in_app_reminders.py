"""Add group_reminder_settings, notifications, and reminder_deliveries tables

Revision ID: 0005_in_app_reminders
Revises: 0004_manual_upi_payments
Create Date: 2026-12-11
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0005_in_app_reminders"
down_revision: Union[str, None] = "0004_manual_upi_payments"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    trigger_type = sa.Enum("scheduled", "manual", name="reminder_trigger_type")
    delivery_status = sa.Enum("sent", "suppressed", "failed", name="reminder_delivery_status")

    op.create_table(
        "group_reminder_settings",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("group_id", sa.String(length=36), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column("before_due_days", sa.JSON(), nullable=False),
        sa.Column("on_due_date", sa.Boolean(), nullable=False),
        sa.Column("overdue_interval_days", sa.Integer(), nullable=False),
        sa.Column("updated_by", sa.String(length=36), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["group_id"], ["groups.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["updated_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("group_id"),
    )
    op.create_index(
        op.f("ix_group_reminder_settings_group_id"),
        "group_reminder_settings",
        ["group_id"],
        unique=True,
    )

    op.create_table(
        "notifications",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("group_id", sa.String(length=36), nullable=False),
        sa.Column("recipient_user_id", sa.String(length=36), nullable=False),
        sa.Column("obligation_id", sa.String(length=36), nullable=True),
        sa.Column("category", sa.String(length=40), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("body", sa.String(length=500), nullable=False),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["group_id"], ["groups.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["obligation_id"], ["billing_obligations.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["recipient_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_notifications_created_at"), "notifications", ["created_at"], unique=False)
    op.create_index(op.f("ix_notifications_group_id"), "notifications", ["group_id"], unique=False)
    op.create_index(op.f("ix_notifications_obligation_id"), "notifications", ["obligation_id"], unique=False)
    op.create_index(
        op.f("ix_notifications_recipient_user_id"),
        "notifications",
        ["recipient_user_id"],
        unique=False,
    )

    op.create_table(
        "reminder_deliveries",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("group_id", sa.String(length=36), nullable=False),
        sa.Column("obligation_id", sa.String(length=36), nullable=False),
        sa.Column("recipient_user_id", sa.String(length=36), nullable=False),
        sa.Column("notification_id", sa.String(length=36), nullable=True),
        sa.Column("channel", sa.String(length=20), nullable=False),
        sa.Column("trigger_type", trigger_type, nullable=False),
        sa.Column("schedule_date_ist", sa.Date(), nullable=False),
        sa.Column("idempotency_key", sa.String(length=160), nullable=False),
        sa.Column("status", delivery_status, nullable=False),
        sa.Column("initiated_by", sa.String(length=36), nullable=True),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["group_id"], ["groups.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["initiated_by"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["notification_id"], ["notifications.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["obligation_id"], ["billing_obligations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["recipient_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("idempotency_key"),
    )
    op.create_index(
        op.f("ix_reminder_deliveries_group_id"),
        "reminder_deliveries",
        ["group_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_reminder_deliveries_idempotency_key"),
        "reminder_deliveries",
        ["idempotency_key"],
        unique=True,
    )
    op.create_index(
        op.f("ix_reminder_deliveries_obligation_id"),
        "reminder_deliveries",
        ["obligation_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_reminder_deliveries_recipient_user_id"),
        "reminder_deliveries",
        ["recipient_user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_reminder_deliveries_sent_at"),
        "reminder_deliveries",
        ["sent_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_table("reminder_deliveries")
    op.drop_table("notifications")
    op.drop_table("group_reminder_settings")
    sa.Enum(name="reminder_delivery_status").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="reminder_trigger_type").drop(op.get_bind(), checkfirst=True)
