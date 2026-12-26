import re
from datetime import datetime
from pydantic import BaseModel, EmailStr, Field, computed_field, field_validator

_UPI_ID_RE = re.compile(r"^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$")


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    display_name: str = Field(min_length=1, max_length=120)

    @field_validator("display_name")
    @classmethod
    def strip_display_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Display name cannot be blank.")
        return cleaned


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=10, max_length=512)
    new_password: str = Field(min_length=8, max_length=128)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class VerifyEmailRequest(BaseModel):
    token: str = Field(min_length=10, max_length=512)


class UserResponse(BaseModel):
    id: str
    email: EmailStr
    display_name: str
    role: str = "member"
    phone: str | None = None
    upi_id: str | None = None
    upi_qr_code_data_url: str | None = None
    in_app_reminders_enabled: bool = True
    payment_updates_enabled: bool = True
    verified_at: datetime | None
    is_active: bool
    created_at: datetime

    model_config = {"from_attributes": True}

    @computed_field
    @property
    def name(self) -> str:
        return self.display_name


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserResponse
    groups: list = []


class UpdateProfileRequest(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=120)
    phone: str | None = Field(default=None, max_length=32)
    upi_id: str | None = Field(default=None, max_length=120)
    upi_qr_code_data_url: str | None = Field(default=None, max_length=700_000)
    in_app_reminders_enabled: bool | None = None
    payment_updates_enabled: bool | None = None

    @field_validator("display_name")
    @classmethod
    def validate_display_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Display name cannot be blank.")
        return cleaned

    @field_validator("phone")
    @classmethod
    def normalize_phone(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None

    @field_validator("upi_id")
    @classmethod
    def validate_upi_id(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip().lower()
        if not cleaned:
            return None
        if not _UPI_ID_RE.match(cleaned):
            raise ValueError("Enter a valid UPI ID (e.g. name@bank).")
        return cleaned

    @field_validator("upi_qr_code_data_url")
    @classmethod
    def validate_upi_qr_code_data_url(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            return None
        if not re.match(
            r"^data:image/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$", cleaned
        ):
            raise ValueError(
                "QR code image must be a valid PNG, JPG, or WebP data URL."
            )
        return cleaned


class MessageResponse(BaseModel):
    message: str
    dev_token: str | None = None
