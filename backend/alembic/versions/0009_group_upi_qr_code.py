"""add qr_code_data_url to group_upi_settings

Revision ID: 0009_group_upi_qr_code
Revises: 0008_shared_expenses_and_saas_basics
Create Date: 2026-12-12 17:27:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "0009_group_upi_qr_code"
down_revision = "0008_shared_expenses_and_saas_basics"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("group_upi_settings") as batch_op:
        batch_op.add_column(sa.Column("qr_code_data_url", sa.Text(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("group_upi_settings") as batch_op:
        batch_op.drop_column("qr_code_data_url")
