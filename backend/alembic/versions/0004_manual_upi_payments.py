"""Add group_upi_settings and payment_submissions tables

Revision ID: 0004_manual_upi_payments
Revises: 0003_billing_cycles_obligations
Create Date: 2026-12-11
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0004_manual_upi_payments"
down_revision: Union[str, None] = "0003_billing_cycles_obligations"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    submission_status = sa.Enum(
        "pending_verification",
        "approved",
        "rejected",
        name="payment_submission_status",
    )

    op.create_table(
        "group_upi_settings",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("group_id", sa.String(length=36), nullable=False),
        sa.Column("payee_name", sa.String(length=120), nullable=False),
        sa.Column("upi_id", sa.String(length=120), nullable=False),
        sa.Column("updated_by", sa.String(length=36), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["group_id"], ["groups.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["updated_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("group_id"),
    )
    op.create_index(
        op.f("ix_group_upi_settings_group_id"),
        "group_upi_settings",
        ["group_id"],
        unique=True,
    )

    op.create_table(
        "payment_submissions",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("group_id", sa.String(length=36), nullable=False),
        sa.Column("obligation_id", sa.String(length=36), nullable=False),
        sa.Column("member_user_id", sa.String(length=36), nullable=False),
        sa.Column("amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column("upi_reference", sa.String(length=80), nullable=True),
        sa.Column("payment_note", sa.String(length=300), nullable=True),
        sa.Column("payee_name_snapshot", sa.String(length=120), nullable=False),
        sa.Column("upi_id_snapshot", sa.String(length=120), nullable=False),
        sa.Column("status", submission_status, nullable=False),
        sa.Column("rejection_reason", sa.String(length=500), nullable=True),
        sa.Column("reviewed_by", sa.String(length=36), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("receipt_number", sa.String(length=64), nullable=True),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["group_id"], ["groups.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["member_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["obligation_id"], ["billing_obligations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["reviewed_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("receipt_number"),
    )
    op.create_index(
        op.f("ix_payment_submissions_group_id"),
        "payment_submissions",
        ["group_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_payment_submissions_member_user_id"),
        "payment_submissions",
        ["member_user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_payment_submissions_obligation_id"),
        "payment_submissions",
        ["obligation_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_payment_submissions_status"),
        "payment_submissions",
        ["status"],
        unique=False,
    )
    op.create_index(
        "uq_active_submission_per_obligation",
        "payment_submissions",
        ["obligation_id"],
        unique=True,
        postgresql_where=sa.text("status = 'pending_verification'"),
        sqlite_where=sa.text("status = 'pending_verification'"),
    )


def downgrade() -> None:
    op.drop_index("uq_active_submission_per_obligation", table_name="payment_submissions")
    op.drop_table("payment_submissions")
    op.drop_table("group_upi_settings")
    sa.Enum(name="payment_submission_status").drop(op.get_bind(), checkfirst=True)
