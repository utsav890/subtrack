from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal
from pydantic import BaseModel

from app.schemas.billing import BillingObligationResponse, BillingSummaryResponse
from app.schemas.payment import PaymentSubmissionResponse

AuditCategory = Literal[
    "auth",
    "group",
    "subscription",
    "billing",
    "payment",
    "reminder",
    "export",
]

ReportType = Literal[
    "obligations",
    "payments",
    "subscriptions",
    "member-balances",
]


class UpcomingDueDateItem(BaseModel):
    due_date: date
    obligation_count: int
    total_amount: Decimal


class MonthlyCollectionPoint(BaseModel):
    month_label: str
    expected: Decimal
    collected: Decimal
    pending: Decimal


class AuditLogEntryResponse(BaseModel):
    id: str
    group_id: str | None
    actor_id: str | None
    actor_name: str
    action: str
    category: str
    target_type: str
    target_id: str | None
    safe_metadata: dict[str, Any]
    created_at: datetime


class PaginatedAuditLogResponse(BaseModel):
    items: list[AuditLogEntryResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class AdminOverviewResponse(BaseModel):
    group_id: str
    group_name: str
    summary: BillingSummaryResponse
    pending_obligations: list[BillingObligationResponse]
    upcoming_due_dates: list[UpcomingDueDateItem]
    recent_approved_payments: list[PaymentSubmissionResponse]
    recent_activity: list[AuditLogEntryResponse]
    monthly_breakdown: list[MonthlyCollectionPoint]


class SubscriptionReportRow(BaseModel):
    subscription_id: str
    name: str
    provider: str
    status: str
    expected: Decimal
    collected: Decimal
    pending: Decimal
    overdue: Decimal
    waived: Decimal


class MemberBalanceReportRow(BaseModel):
    member_user_id: str
    display_name: str
    email: str
    role: str
    status: str
    expected: Decimal
    collected: Decimal
    pending: Decimal
    overdue: Decimal
    waived: Decimal


class ReportResponse(BaseModel):
    report_type: ReportType
    total: int
    rows: list[dict[str, Any]]


class NetBalanceTransfer(BaseModel):
    from_user_id: str
    from_name: str
    to_user_id: str
    to_name: str
    amount: Decimal


class NetBalancesResponse(BaseModel):
    group_id: str
    currency: str
    transfers: list[NetBalanceTransfer]
