import enum
import uuid
from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import (
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class PaymentSubmissionStatus(str, enum.Enum):
    pending_verification = "pending_verification"
    approved = "approved"
    rejected = "rejected"


class GroupUpiSettings(Base):
    __tablename__ = "group_upi_settings"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    group_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("groups.id", ondelete="CASCADE"), unique=True, nullable=False, index=True
    )
    payee_name: Mapped[str] = mapped_column(String(120), nullable=False)
    upi_id: Mapped[str] = mapped_column(String(120), nullable=False)
    qr_code_data_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_by: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


class PaymentSubmission(Base):
    __tablename__ = "payment_submissions"
    __table_args__ = (
        Index(
            "uq_active_submission_per_obligation",
            "obligation_id",
            unique=True,
            sqlite_where=text("status = 'pending_verification'"),
            postgresql_where=text("status = 'pending_verification'"),
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    group_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("groups.id", ondelete="CASCADE"), nullable=False, index=True
    )
    obligation_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("billing_obligations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    member_user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    upi_reference: Mapped[str | None] = mapped_column(String(80), nullable=True)
    payment_note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    payee_name_snapshot: Mapped[str] = mapped_column(String(120), nullable=False)
    upi_id_snapshot: Mapped[str] = mapped_column(String(120), nullable=False)
    status: Mapped[PaymentSubmissionStatus] = mapped_column(
        Enum(PaymentSubmissionStatus, name="payment_submission_status"),
        default=PaymentSubmissionStatus.pending_verification,
        nullable=False,
        index=True,
    )
    rejection_reason: Mapped[str | None] = mapped_column(String(500), nullable=True)
    reviewed_by: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    receipt_number: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True)
    submitted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    obligation = relationship("BillingObligation")
    member_user = relationship("User", foreign_keys=[member_user_id])
    reviewer_user = relationship("User", foreign_keys=[reviewed_by])
