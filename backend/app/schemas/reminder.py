from datetime import date, datetime
from decimal import Decimal
from pydantic import BaseModel, Field, field_validator

from app.models.billing import ObligationStatus
from app.models.reminder import ReminderDeliveryStatus, ReminderTriggerType


class ReminderSettingsUpdateRequest(BaseModel):
    enabled: bool = True
    before_due_days: list[int] = Field(default_factory=lambda: [5, 2], max_length=10)
    on_due_date: bool = True
    overdue_interval_days: int = Field(default=2, ge=1, le=30)

    @field_validator("before_due_days")
    @classmethod
    def validate_before_due_days(cls, v: list[int]) -> list[int]:
        cleaned = sorted({d for d in v}, reverse=True)
        for d in cleaned:
            if d < 1 or d > 60:
                raise ValueError("before_due_days values must be between 1 and 60.")
        return cleaned


class ReminderSettingsResponse(BaseModel):
    group_id: str
    enabled: bool
    before_due_days: list[int]
    on_due_date: bool
    overdue_interval_days: int
    updated_at: datetime | None


class EligibleObligationResponse(BaseModel):
    obligation_id: str
    member_user_id: str
    member_display_name: str
    member_email: str
    subscription_name_snapshot: str
    amount: Decimal
    currency: str
    due_date: date
    status: ObligationStatus
    eligible: bool
    suppression_reason: str | None


class ManualReminderSendRequest(BaseModel):
    obligation_ids: list[str] = Field(min_length=1, max_length=50)
    idempotency_key: str = Field(min_length=8, max_length=120)

    @field_validator("idempotency_key")
    @classmethod
    def validate_idempotency_key(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 8:
            raise ValueError("idempotency_key must be at least 8 non-whitespace characters.")
        return cleaned


class ReminderDeliveryResponse(BaseModel):
    id: str
    group_id: str
    obligation_id: str
    subscription_name_snapshot: str
    recipient_user_id: str
    recipient_display_name: str
    channel: str
    trigger_type: ReminderTriggerType
    schedule_date_ist: date
    status: ReminderDeliveryStatus
    initiated_by_name: str | None
    sent_at: datetime


class ManualReminderSendResponse(BaseModel):
    sent_count: int
    skipped_count: int
    idempotent_replay: bool = False
    deliveries: list[ReminderDeliveryResponse]


class NotificationResponse(BaseModel):
    id: str
    group_id: str
    obligation_id: str | None
    category: str
    title: str
    body: str
    channel: str = "in_app"
    read_at: datetime | None
    created_at: datetime


class MyNotificationsResponse(BaseModel):
    unread_count: int
    notifications: list[NotificationResponse]
