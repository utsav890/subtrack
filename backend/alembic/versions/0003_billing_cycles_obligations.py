"""Add billing_cycles and billing_obligations tables

Revision ID: 0003_billing_cycles_obligations
Revises: 0002_subscriptions
Create Date: 2026-12-11
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0003_billing_cycles_obligations"
down_revision: Union[str, None] = "0002_subscriptions"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    obligation_status = sa.Enum(
        "pending", "paid", "overdue", "waived", "cancelled", name="obligation_status"
    )

    op.create_table(
        "billing_cycles",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("group_id", sa.String(length=36), nullable=False),
        sa.Column("subscription_id", sa.String(length=36), nullable=False),
        sa.Column("period_start", sa.Date(), nullable=False),
        sa.Column("period_end", sa.Date(), nullable=False),
        sa.Column("generation_key", sa.String(length=120), nullable=False),
        sa.Column("generated_by", sa.String(length=36), nullable=False),
        sa.Column("generated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["generated_by"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["group_id"], ["groups.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["subscription_id"], ["subscriptions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "subscription_id",
            "period_start",
            "period_end",
            name="uq_billing_cycle_subscription_period",
        ),
    )
    op.create_index(op.f("ix_billing_cycles_group_id"), "billing_cycles", ["group_id"], unique=False)
    op.create_index(
        op.f("ix_billing_cycles_subscription_id"),
        "billing_cycles",
        ["subscription_id"],
        unique=False,
    )

    op.create_table(
        "billing_obligations",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("group_id", sa.String(length=36), nullable=False),
        sa.Column("subscription_id", sa.String(length=36), nullable=False),
        sa.Column("billing_cycle_id", sa.String(length=36), nullable=False),
        sa.Column("member_user_id", sa.String(length=36), nullable=False),
        sa.Column("subscription_name_snapshot", sa.String(length=120), nullable=False),
        sa.Column("provider_snapshot", sa.String(length=120), nullable=False),
        sa.Column("billing_period_start", sa.Date(), nullable=False),
        sa.Column("billing_period_end", sa.Date(), nullable=False),
        sa.Column("amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column("due_date", sa.Date(), nullable=False),
        sa.Column("status", obligation_status, nullable=False),
        sa.Column("status_reason", sa.String(length=500), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("settled_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["billing_cycle_id"], ["billing_cycles.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["group_id"], ["groups.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["member_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["subscription_id"], ["subscriptions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "subscription_id",
            "member_user_id",
            "billing_period_start",
            "billing_period_end",
            name="uq_billing_obligation_period_member",
        ),
    )
    op.create_index(
        op.f("ix_billing_obligations_billing_cycle_id"),
        "billing_obligations",
        ["billing_cycle_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_billing_obligations_due_date"),
        "billing_obligations",
        ["due_date"],
        unique=False,
    )
    op.create_index(
        op.f("ix_billing_obligations_group_id"),
        "billing_obligations",
        ["group_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_billing_obligations_member_user_id"),
        "billing_obligations",
        ["member_user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_billing_obligations_status"),
        "billing_obligations",
        ["status"],
        unique=False,
    )
    op.create_index(
        op.f("ix_billing_obligations_subscription_id"),
        "billing_obligations",
        ["subscription_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_table("billing_obligations")
    op.drop_table("billing_cycles")
    sa.Enum(name="obligation_status").drop(op.get_bind(), checkfirst=True)
