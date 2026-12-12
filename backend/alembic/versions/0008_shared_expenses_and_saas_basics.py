"""Add shared expense fields and group SaaS settings

Revision ID: 0008_shared_expenses_and_saas_basics
Revises: 0007_user_profile_and_prefs
Create Date: 2026-12-12
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0008_shared_expenses_and_saas_basics"
down_revision: Union[str, None] = "0007_user_profile_and_prefs"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("ALTER TYPE billing_frequency ADD VALUE IF NOT EXISTS 'one_time'")
        sa.Enum("recurring", "one_time", name="expense_type").create(bind, checkfirst=True)
        sa.Enum(
            "streaming",
            "utilities",
            "rent",
            "food_groceries",
            "travel",
            "other",
            name="expense_category",
        ).create(bind, checkfirst=True)

    op.add_column(
        "groups",
        sa.Column("currency", sa.String(length=8), nullable=False, server_default="INR"),
    )
    op.add_column("groups", sa.Column("description", sa.String(length=500), nullable=True))
    op.add_column(
        "groups",
        sa.Column(
            "allow_member_expenses",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
    )

    op.add_column(
        "subscriptions",
        sa.Column(
            "expense_type",
            sa.Enum("recurring", "one_time", name="expense_type"),
            nullable=False,
            server_default="recurring",
        ),
    )
    op.add_column(
        "subscriptions",
        sa.Column(
            "category",
            sa.Enum(
                "streaming",
                "utilities",
                "rent",
                "food_groceries",
                "travel",
                "other",
                name="expense_category",
            ),
            nullable=False,
            server_default="other",
        ),
    )
    op.add_column(
        "subscriptions",
        sa.Column("paid_by_user_id", sa.String(length=36), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("subscriptions", "paid_by_user_id")
    op.drop_column("subscriptions", "category")
    op.drop_column("subscriptions", "expense_type")
    op.drop_column("groups", "allow_member_expenses")
    op.drop_column("groups", "description")
    op.drop_column("groups", "currency")
