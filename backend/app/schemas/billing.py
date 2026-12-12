from datetime import date, datetime
from decimal import Decimal
from pydantic import BaseModel, Field, field_validator

from app.models.billing import ObligationStatus


class ObligationReasonRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=500)

    @field_validator("reason")
    @classmethod
    def validate_reason(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 3:
            raise ValueError("Reason must be at least 3 characters.")
        return cleaned


class BillingObligationResponse(BaseModel):
    id: str
    group_id: str
    subscription_id: str
    billing_cycle_id: str
    member_user_id: str
    member_display_name: str
    member_email: str
    subscription_name_snapshot: str
    provider_snapshot: str
    billing_period_start: date
    billing_period_end: date
    amount: Decimal
    currency: str
    due_date: date
    status: ObligationStatus
    status_reason: str | None
    created_at: datetime
    updated_at: datetime
    settled_at: datetime | None


class BillingCycleGenerateResponse(BaseModel):
    cycle_id: str
    group_id: str
    subscription_id: str
    period_start: date
    period_end: date
    generated_at: datetime
    idempotent_replay: bool
    obligations_count: int
    obligations: list[BillingObligationResponse]


class BillingSummaryResponse(BaseModel):
    group_id: str
    currency: str
    expected: Decimal
    collected: Decimal
    pending: Decimal
    overdue: Decimal
    waived: Decimal
    cancelled: Decimal
    completion_rate: float
