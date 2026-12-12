"""add upi_qr_code_data_url to users

Revision ID: 0010_user_upi_qr_code
Revises: 0009_group_upi_qr_code
Create Date: 2026-12-12 17:38:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "0010_user_upi_qr_code"
down_revision = "0009_group_upi_qr_code"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch_op:
        batch_op.add_column(sa.Column("upi_qr_code_data_url", sa.Text(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_column("upi_qr_code_data_url")
