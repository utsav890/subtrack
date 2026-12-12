import enum
import uuid
from datetime import date, datetime, timezone

from sqlalchemy import Boolean, Date, DateTime, Enum, ForeignKey, Integer, JSON, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class ReminderTriggerType(str, enum.Enum):
    scheduled = "scheduled"
    manual = "manual"


class ReminderDeliveryStatus(str, enum.Enum):
    sent = "sent"
    suppressed = "suppressed"
    failed = "failed"


class GroupReminderSettings(Base):
    __tablename__ = "group_reminder_settings"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    group_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("groups.id", ondelete="CASCADE"), unique=True, nullable=False, index=True
    )
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    before_due_days: Mapped[list[int]] = mapped_column(
        JSON, default=lambda: [5, 2], nullable=False
    )
    on_due_date: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    overdue_interval_days: Mapped[int] = mapped_column(Integer, default=2, nullable=False)
    updated_by: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    group_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("groups.id", ondelete="CASCADE"), nullable=False, index=True
    )
    recipient_user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    obligation_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("billing_obligations.id", ondelete="SET NULL"), nullable=True, index=True
    )
    category: Mapped[str] = mapped_column(String(40), default="payment_reminder", nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    body: Mapped[str] = mapped_column(String(500), nullable=False)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False, index=True
    )


class ReminderDelivery(Base):
    __tablename__ = "reminder_deliveries"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    group_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("groups.id", ondelete="CASCADE"), nullable=False, index=True
    )
    obligation_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("billing_obligations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    recipient_user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    notification_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("notifications.id", ondelete="SET NULL"), nullable=True
    )
    channel: Mapped[str] = mapped_column(String(20), default="in_app", nullable=False)
    trigger_type: Mapped[ReminderTriggerType] = mapped_column(
        Enum(ReminderTriggerType, name="reminder_trigger_type"), nullable=False
    )
    schedule_date_ist: Mapped[date] = mapped_column(Date, nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(160), unique=True, nullable=False, index=True)
    status: Mapped[ReminderDeliveryStatus] = mapped_column(
        Enum(ReminderDeliveryStatus, name="reminder_delivery_status"),
        default=ReminderDeliveryStatus.sent,
        nullable=False,
    )
    initiated_by: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    sent_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False, index=True
    )

    obligation = relationship("BillingObligation")
    recipient_user = relationship("User", foreign_keys=[recipient_user_id])
    initiator_user = relationship("User", foreign_keys=[initiated_by])


class ManualReminderRequest(Base):
    __tablename__ = "manual_reminder_requests"
    __table_args__ = (
        UniqueConstraint("group_id", "idempotency_key", name="uq_manual_reminder_batch_key"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    group_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("groups.id", ondelete="CASCADE"), nullable=False, index=True
    )
    idempotency_key: Mapped[str] = mapped_column(String(120), nullable=False)
    requested_by: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    obligation_ids: Mapped[list[str]] = mapped_column(JSON, nullable=False)
    sent_count: Mapped[int] = mapped_column(Integer, nullable=False)
    skipped_count: Mapped[int] = mapped_column(Integer, nullable=False)
    delivery_ids: Mapped[list[str]] = mapped_column(JSON, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )
