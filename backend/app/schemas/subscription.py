from datetime import date, datetime
from decimal import Decimal
from pydantic import BaseModel, Field, field_validator, model_validator

from app.models.subscription import (
    BillingFrequency,
    ExpenseCategory,
    ExpenseType,
    SubscriptionStatus,
)


class AssignmentInput(BaseModel):
    member_user_id: str = Field(min_length=1, max_length=36)
    contribution_amount: Decimal = Field(ge=Decimal("0.00"), max_digits=12, decimal_places=2)


class SubscriptionCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    provider: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    price_amount: Decimal = Field(gt=Decimal("0.00"), max_digits=12, decimal_places=2)
    currency: str = Field(default="INR", min_length=3, max_length=3)
    expense_type: ExpenseType = ExpenseType.recurring
    category: ExpenseCategory = ExpenseCategory.other
    paid_by_user_id: str | None = Field(default=None, max_length=36)
    billing_frequency: BillingFrequency = BillingFrequency.monthly
    custom_interval_days: int | None = Field(default=None, ge=1, le=3650)
    billing_day: int | None = Field(default=None, ge=1, le=31)
    next_renewal_date: date
    assignments: list[AssignmentInput] = Field(default_factory=list)

    @field_validator("name", "provider")
    @classmethod
    def strip_non_empty(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, v: str) -> str:
        cleaned = v.strip().upper()
        if len(cleaned) != 3 or not cleaned.isalpha():
            raise ValueError("Currency must be a 3-letter ISO code.")
        return cleaned

    @model_validator(mode="after")
    def validate_frequency_fields(self) -> "SubscriptionCreateRequest":
        if self.expense_type == ExpenseType.one_time or self.billing_frequency == BillingFrequency.one_time:
            self.expense_type = ExpenseType.one_time
            self.billing_frequency = BillingFrequency.one_time
            self.custom_interval_days = None
        elif self.billing_frequency == BillingFrequency.custom:
            if self.custom_interval_days is None:
                raise ValueError("custom_interval_days is required for custom billing frequency.")
        elif self.custom_interval_days is not None:
            raise ValueError("custom_interval_days is only allowed for custom billing frequency.")

        seen: set[str] = set()
        for a in self.assignments:
            if a.member_user_id in seen:
                raise ValueError("Duplicate member_user_id in assignments.")
            seen.add(a.member_user_id)
        return self


class SubscriptionUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    provider: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    price_amount: Decimal | None = Field(default=None, gt=Decimal("0.00"), max_digits=12, decimal_places=2)
    currency: str | None = Field(default=None, min_length=3, max_length=3)
    expense_type: ExpenseType | None = None
    category: ExpenseCategory | None = None
    paid_by_user_id: str | None = Field(default=None, max_length=36)
    billing_frequency: BillingFrequency | None = None
    custom_interval_days: int | None = Field(default=None, ge=1, le=3650)
    billing_day: int | None = Field(default=None, ge=1, le=31)
    next_renewal_date: date | None = None
    status: SubscriptionStatus | None = None

    @field_validator("name", "provider")
    @classmethod
    def strip_optional_non_empty(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("currency")
    @classmethod
    def normalize_optional_currency(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip().upper()
        if len(cleaned) != 3 or not cleaned.isalpha():
            raise ValueError("Currency must be a 3-letter ISO code.")
        return cleaned


class AssignmentCreateRequest(BaseModel):
    member_user_id: str = Field(min_length=1, max_length=36)
    contribution_amount: Decimal = Field(ge=Decimal("0.00"), max_digits=12, decimal_places=2)


class AssignmentUpdateRequest(BaseModel):
    contribution_amount: Decimal = Field(ge=Decimal("0.00"), max_digits=12, decimal_places=2)


class SubscriptionAssignmentResponse(BaseModel):
    id: str
    subscription_id: str
    member_user_id: str
    member_display_name: str
    member_email: str
    contribution_amount: Decimal
    assigned_at: datetime
    updated_at: datetime


class SubscriptionResponse(BaseModel):
    id: str
    group_id: str
    name: str
    provider: str
    description: str | None
    price_amount: Decimal
    currency: str
    expense_type: ExpenseType
    category: ExpenseCategory
    paid_by_user_id: str | None
    paid_by_name: str | None = None
    billing_frequency: BillingFrequency
    custom_interval_days: int | None
    billing_day: int | None
    next_renewal_date: date
    status: SubscriptionStatus
    created_by: str
    created_at: datetime
    updated_at: datetime
    assignments: list[SubscriptionAssignmentResponse]
