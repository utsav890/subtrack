import re
from datetime import datetime
from decimal import Decimal
from pydantic import BaseModel, Field, field_validator

from app.models.payment import PaymentSubmissionStatus

UPI_VPA_REGEX = re.compile(r"^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9]{2,64}$")
QR_DATA_URL_REGEX = re.compile(
    r"^data:image/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$"
)


class UpiSettingsUpdateRequest(BaseModel):
    payee_name: str = Field(min_length=2, max_length=120)
    upi_id: str = Field(min_length=5, max_length=120)
    qr_code_data_url: str | None = Field(default=None, max_length=700_000)

    @field_validator("payee_name")
    @classmethod
    def validate_payee_name(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 2:
            raise ValueError("Payee name must be at least 2 characters.")
        return cleaned

    @field_validator("upi_id")
    @classmethod
    def validate_upi_id(cls, v: str) -> str:
        cleaned = v.strip().lower()
        if not UPI_VPA_REGEX.match(cleaned):
            raise ValueError("Enter a valid UPI ID (e.g. name@okicici).")
        return cleaned

    @field_validator("qr_code_data_url")
    @classmethod
    def validate_qr_code_data_url(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            return None
        if not QR_DATA_URL_REGEX.match(cleaned):
            raise ValueError(
                "QR code image must be a valid PNG, JPG, or WebP data URL."
            )
        return cleaned


class UpiSettingsResponse(BaseModel):
    group_id: str
    payee_name: str
    upi_id: str
    qr_code_data_url: str | None = None
    updated_at: datetime


class UpiInstructionsResponse(BaseModel):
    obligation_id: str
    group_id: str
    subscription_name: str
    payee_name: str
    upi_id: str
    qr_code_data_url: str | None = None
    amount: Decimal
    currency: str
    obligation_reference: str
    upi_deep_link: str


class PaymentSubmissionCreateRequest(BaseModel):
    upi_reference: str | None = Field(default=None, max_length=80)
    payment_note: str | None = Field(default=None, max_length=300)

    @field_validator("upi_reference", "payment_note")
    @classmethod
    def clean_optional(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None


class PaymentRejectRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=500)

    @field_validator("reason")
    @classmethod
    def validate_reason(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 3:
            raise ValueError("Rejection reason must be at least 3 characters.")
        return cleaned


class DirectPaymentRecordRequest(BaseModel):
    obligation_id: str = Field(min_length=1, max_length=36)
    payment_method: str = Field(default="cash", min_length=2, max_length=32)
    reference_note: str | None = Field(default=None, max_length=300)


class PaymentSubmissionResponse(BaseModel):
    id: str
    group_id: str
    obligation_id: str
    subscription_name_snapshot: str
    member_user_id: str
    member_display_name: str
    member_email: str
    amount: Decimal
    currency: str
    upi_reference: str | None
    payment_note: str | None
    payee_name_snapshot: str
    upi_id_snapshot: str
    status: PaymentSubmissionStatus
    rejection_reason: str | None
    reviewed_by_name: str | None
    reviewed_at: datetime | None
    receipt_number: str | None
    submitted_at: datetime
    updated_at: datetime
