"""Add subscriptions and subscription_assignments tables

Revision ID: 0002_subscriptions
Revises: 0001_initial_auth_groups
Create Date: 2026-12-11
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0002_subscriptions"
down_revision: Union[str, None] = "0001_initial_auth_groups"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    billing_frequency = sa.Enum("monthly", "annual", "custom", name="billing_frequency")
    subscription_status = sa.Enum("active", "paused", "archived", name="subscription_status")

    op.create_table(
        "subscriptions",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("group_id", sa.String(length=36), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("provider", sa.String(length=120), nullable=False),
        sa.Column("description", sa.String(length=500), nullable=True),
        sa.Column("price_amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column("billing_frequency", billing_frequency, nullable=False),
        sa.Column("custom_interval_days", sa.Integer(), nullable=True),
        sa.Column("billing_day", sa.Integer(), nullable=True),
        sa.Column("next_renewal_date", sa.Date(), nullable=False),
        sa.Column("status", subscription_status, nullable=False),
        sa.Column("created_by", sa.String(length=36), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["group_id"], ["groups.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_subscriptions_group_id"), "subscriptions", ["group_id"], unique=False)

    op.create_table(
        "subscription_assignments",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("subscription_id", sa.String(length=36), nullable=False),
        sa.Column("member_user_id", sa.String(length=36), nullable=False),
        sa.Column("contribution_amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("assigned_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["member_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["subscription_id"], ["subscriptions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "subscription_id", "member_user_id", name="uq_subscription_member_assignment"
        ),
    )
    op.create_index(
        op.f("ix_subscription_assignments_member_user_id"),
        "subscription_assignments",
        ["member_user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_subscription_assignments_subscription_id"),
        "subscription_assignments",
        ["subscription_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_table("subscription_assignments")
    op.drop_table("subscriptions")
    sa.Enum(name="subscription_status").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="billing_frequency").drop(op.get_bind(), checkfirst=True)
