import enum
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal

from sqlalchemy import (
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class BillingFrequency(str, enum.Enum):
    monthly = "monthly"
    annual = "annual"
    custom = "custom"
    one_time = "one_time"


class ExpenseType(str, enum.Enum):
    recurring = "recurring"
    one_time = "one_time"


class ExpenseCategory(str, enum.Enum):
    streaming = "streaming"
    utilities = "utilities"
    rent = "rent"
    food_groceries = "food_groceries"
    travel = "travel"
    other = "other"


class SubscriptionStatus(str, enum.Enum):
    active = "active"
    paused = "paused"
    archived = "archived"


class Subscription(Base):
    __tablename__ = "subscriptions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    group_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("groups.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    provider: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    price_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="INR", nullable=False)
    expense_type: Mapped[ExpenseType] = mapped_column(
        Enum(ExpenseType, name="expense_type"),
        default=ExpenseType.recurring,
        nullable=False,
    )
    category: Mapped[ExpenseCategory] = mapped_column(
        Enum(ExpenseCategory, name="expense_category"),
        default=ExpenseCategory.other,
        nullable=False,
    )
    paid_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    billing_frequency: Mapped[BillingFrequency] = mapped_column(
        Enum(BillingFrequency, name="billing_frequency"), nullable=False
    )
    custom_interval_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    billing_day: Mapped[int | None] = mapped_column(Integer, nullable=True)
    next_renewal_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[SubscriptionStatus] = mapped_column(
        Enum(SubscriptionStatus, name="subscription_status"),
        default=SubscriptionStatus.active,
        nullable=False,
    )
    created_by: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    assignments = relationship(
        "SubscriptionAssignment",
        back_populates="subscription",
        cascade="all, delete-orphan",
        order_by="SubscriptionAssignment.assigned_at.asc()",
    )


class SubscriptionAssignment(Base):
    __tablename__ = "subscription_assignments"
    __table_args__ = (
        UniqueConstraint("subscription_id", "member_user_id", name="uq_subscription_member_assignment"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    subscription_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("subscriptions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    member_user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    contribution_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    assigned_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    subscription = relationship("Subscription", back_populates="assignments")
    member_user = relationship("User")
