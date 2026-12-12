from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
import math
from typing import Any
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session, joinedload

from app.api.billing import _serialize_obligation
from app.api.deps import get_active_membership, get_current_user, require_group_admin
from app.api.payments import _serialize_submission
from app.core.database import get_db
from app.models.audit_log import AuditLog
from app.models.billing import BillingObligation, ObligationStatus
from app.models.group import Group, GroupMembership
from app.models.payment import PaymentSubmission, PaymentSubmissionStatus
from app.models.subscription import Subscription
from app.models.user import User
from app.schemas.analytics import (
    AdminOverviewResponse,
    AuditCategory,
    AuditLogEntryResponse,
    MemberBalanceReportRow,
    MonthlyCollectionPoint,
    NetBalancesResponse,
    NetBalanceTransfer,
    PaginatedAuditLogResponse,
    ReportResponse,
    ReportType,
    SubscriptionReportRow,
    UpcomingDueDateItem,
)
from app.schemas.billing import BillingSummaryResponse
from app.services.billing_service import apply_overdue_transitions, today_in_business_tz
from app.services.export_service import build_safe_csv

router = APIRouter(prefix="/groups/{group_id}", tags=["analytics"])

IST = ZoneInfo("Asia/Kolkata")
MAX_EXPORT_ROWS = 1000

ALLOWED_TARGET_TYPES = {
    "group",
    "group_upi_settings",
    "group_reminder_settings",
    "invitation",
    "subscription",
    "subscription_assignment",
    "billing_cycle",
    "billing_obligation",
    "payment_submission",
    "reminder_delivery",
    "manual_reminder_request",
    "report_export",
}

SENSITIVE_METADATA_KEYS = {
    "password",
    "password_hash",
    "token",
    "refresh_token",
    "access_token",
    "secret",
    "upi_reference",
    "utr",
    "payment_note",
    "upi_id",
}


def sanitize_audit_metadata(raw: dict[str, Any] | None) -> dict[str, Any]:
    if not raw:
        return {}
    clean: dict[str, Any] = {}
    for k, v in raw.items():
        if k.lower() in SENSITIVE_METADATA_KEYS:
            continue
        clean[k] = v
    return clean


def _action_category(action: str) -> str:
    prefix = action.split(".", 1)[0]
    if prefix in {"auth", "group", "subscription", "billing", "payment", "reminder", "export"}:
        return prefix
    return "group"


def _serialize_audit_log(row: AuditLog, user_names: dict[str, str]) -> AuditLogEntryResponse:
    actor_name = user_names.get(row.actor_id, "System") if row.actor_id else "System"
    return AuditLogEntryResponse(
        id=row.id,
        group_id=row.group_id,
        actor_id=row.actor_id,
        actor_name=actor_name,
        action=row.action,
        category=_action_category(row.action),
        target_type=row.target_type,
        target_id=row.target_id,
        safe_metadata=sanitize_audit_metadata(row.metadata_json),
        created_at=row.created_at,
    )


def _ist_date_range_to_utc(
    date_from: date | None, date_to: date | None
) -> tuple[datetime | None, datetime | None]:
    if date_from and date_to and date_from > date_to:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="date_from must be on or before date_to.",
        )
    start_utc = (
        datetime.combine(date_from, time.min, tzinfo=IST).astimezone(timezone.utc)
        if date_from
        else None
    )
    end_utc = (
        datetime.combine(date_to + timedelta(days=1), time.min, tzinfo=IST).astimezone(timezone.utc)
        if date_to
        else None
    )
    return start_utc, end_utc


@router.get("/overview", response_model=AdminOverviewResponse)
def get_admin_overview(
    group_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    group = db.get(Group, group_id)
    if not group:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found.")

    apply_overdue_transitions(db, group_id=group_id)

    obs = (
        db.query(BillingObligation)
        .options(joinedload(BillingObligation.member_user))
        .filter(BillingObligation.group_id == group_id)
        .order_by(BillingObligation.due_date.asc(), BillingObligation.created_at.asc())
        .all()
    )

    pending = sum((o.amount for o in obs if o.status == ObligationStatus.pending), Decimal("0.00"))
    overdue = sum((o.amount for o in obs if o.status == ObligationStatus.overdue), Decimal("0.00"))
    waived = sum((o.amount for o in obs if o.status == ObligationStatus.waived), Decimal("0.00"))
    cancelled = sum(
        (o.amount for o in obs if o.status == ObligationStatus.cancelled), Decimal("0.00")
    )
    collected = sum((o.amount for o in obs if o.status == ObligationStatus.paid), Decimal("0.00"))
    expected = pending + overdue + waived + collected
    completion_rate = round(float(collected / expected * 100), 1) if expected > 0 else 0.0

    summary = BillingSummaryResponse(
        group_id=group_id,
        currency="INR",
        expected=expected,
        collected=collected,
        pending=pending,
        overdue=overdue,
        waived=waived,
        cancelled=cancelled,
        completion_rate=completion_rate,
    )

    open_obs = [o for o in obs if o.status in (ObligationStatus.overdue, ObligationStatus.pending)]
    open_obs.sort(key=lambda o: (0 if o.status == ObligationStatus.overdue else 1, o.due_date))

    due_buckets: dict[date, list[BillingObligation]] = defaultdict(list)
    for o in open_obs:
        due_buckets[o.due_date].append(o)
    upcoming_due_dates = [
        UpcomingDueDateItem(
            due_date=d,
            obligation_count=len(items),
            total_amount=sum((i.amount for i in items), Decimal("0.00")),
        )
        for d, items in sorted(due_buckets.items())[:5]
    ]

    month_buckets: dict[str, dict[str, Decimal]] = {}
    for o in obs:
        if o.status == ObligationStatus.cancelled:
            continue
        key = o.billing_period_start.strftime("%Y-%m")
        if key not in month_buckets:
            month_buckets[key] = {
                "expected": Decimal("0.00"),
                "collected": Decimal("0.00"),
                "pending": Decimal("0.00"),
            }
        month_buckets[key]["expected"] += o.amount
        if o.status == ObligationStatus.paid:
            month_buckets[key]["collected"] += o.amount
        elif o.status in (ObligationStatus.pending, ObligationStatus.overdue):
            month_buckets[key]["pending"] += o.amount

    monthly_breakdown = [
        MonthlyCollectionPoint(
            month_label=datetime.strptime(k, "%Y-%m").strftime("%b %Y"),
            expected=v["expected"],
            collected=v["collected"],
            pending=v["pending"],
        )
        for k, v in sorted(month_buckets.items())[-6:]
    ]

    approved_payments = (
        db.query(PaymentSubmission)
        .options(
            joinedload(PaymentSubmission.obligation),
            joinedload(PaymentSubmission.member_user),
            joinedload(PaymentSubmission.reviewer_user),
        )
        .filter(
            PaymentSubmission.group_id == group_id,
            PaymentSubmission.status == PaymentSubmissionStatus.approved,
        )
        .order_by(PaymentSubmission.reviewed_at.desc())
        .limit(5)
        .all()
    )

    audit_rows = (
        db.query(AuditLog)
        .filter(AuditLog.group_id == group_id)
        .order_by(AuditLog.created_at.desc())
        .limit(8)
        .all()
    )
    actor_ids = {r.actor_id for r in audit_rows if r.actor_id}
    user_names = (
        {u.id: u.display_name for u in db.query(User).filter(User.id.in_(actor_ids)).all()}
        if actor_ids
        else {}
    )

    return AdminOverviewResponse(
        group_id=group.id,
        group_name=group.name,
        summary=summary,
        pending_obligations=[_serialize_obligation(o) for o in open_obs[:10]],
        upcoming_due_dates=upcoming_due_dates,
        recent_approved_payments=[_serialize_submission(p) for p in approved_payments],
        recent_activity=[_serialize_audit_log(r, user_names) for r in audit_rows],
        monthly_breakdown=monthly_breakdown,
    )


@router.get("/audit-logs", response_model=PaginatedAuditLogResponse)
def list_audit_logs(
    group_id: str,
    actor_id: str | None = Query(default=None),
    category: AuditCategory | None = Query(default=None),
    target_type: str | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    page: int = Query(default=1, ge=1, le=1000),
    page_size: int = Query(default=20, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    if target_type is not None and target_type not in ALLOWED_TARGET_TYPES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid target_type filter.",
        )

    start_utc, end_utc = _ist_date_range_to_utc(date_from, date_to)

    query = db.query(AuditLog).filter(AuditLog.group_id == group_id)
    if actor_id is not None:
        query = query.filter(AuditLog.actor_id == actor_id)
    if category is not None:
        query = query.filter(AuditLog.action.startswith(f"{category}."))
    if target_type is not None:
        query = query.filter(AuditLog.target_type == target_type)
    if start_utc is not None:
        query = query.filter(AuditLog.created_at >= start_utc)
    if end_utc is not None:
        query = query.filter(AuditLog.created_at < end_utc)

    total = query.count()
    total_pages = max(1, math.ceil(total / page_size))
    rows = (
        query.order_by(AuditLog.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    actor_ids = {r.actor_id for r in rows if r.actor_id}
    user_names = (
        {u.id: u.display_name for u in db.query(User).filter(User.id.in_(actor_ids)).all()}
        if actor_ids
        else {}
    )

    return PaginatedAuditLogResponse(
        items=[_serialize_audit_log(r, user_names) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def _build_report_rows(
    *,
    db: Session,
    group_id: str,
    report_type: ReportType,
    status_filter: str | None,
    date_from: date | None,
    date_to: date | None,
) -> list[dict[str, Any]]:
    if date_from and date_to and date_from > date_to:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="date_from must be on or before date_to.",
        )

    apply_overdue_transitions(db, group_id=group_id)

    if report_type == "obligations":
        allowed_statuses = {s.value for s in ObligationStatus}
        if status_filter and status_filter not in allowed_statuses:
            raise HTTPException(status_code=422, detail="Invalid obligation status filter.")
        q = (
            db.query(BillingObligation)
            .options(joinedload(BillingObligation.member_user))
            .filter(BillingObligation.group_id == group_id)
        )
        if status_filter:
            q = q.filter(BillingObligation.status == ObligationStatus(status_filter))
        if date_from:
            q = q.filter(BillingObligation.due_date >= date_from)
        if date_to:
            q = q.filter(BillingObligation.due_date <= date_to)
        obs = q.order_by(BillingObligation.due_date.desc()).limit(MAX_EXPORT_ROWS).all()
        return [
            {
                "id": o.id,
                "member_name": o.member_user.display_name if o.member_user else "",
                "member_email": o.member_user.email if o.member_user else "",
                "subscription": o.subscription_name_snapshot,
                "period_start": o.billing_period_start.isoformat(),
                "period_end": o.billing_period_end.isoformat(),
                "due_date": o.due_date.isoformat(),
                "amount": str(o.amount),
                "currency": o.currency,
                "status": o.status.value,
                "status_reason": o.status_reason or "",
            }
            for o in obs
        ]

    if report_type == "payments":
        allowed_pay_statuses = {
            PaymentSubmissionStatus.approved.value,
            PaymentSubmissionStatus.rejected.value,
            PaymentSubmissionStatus.pending_verification.value,
        }
        if status_filter and status_filter not in allowed_pay_statuses:
            raise HTTPException(status_code=422, detail="Invalid payment status filter.")

        start_utc, end_utc = _ist_date_range_to_utc(date_from, date_to)
        q = (
            db.query(PaymentSubmission)
            .options(
                joinedload(PaymentSubmission.obligation),
                joinedload(PaymentSubmission.member_user),
                joinedload(PaymentSubmission.reviewer_user),
            )
            .filter(PaymentSubmission.group_id == group_id)
        )
        if status_filter:
            q = q.filter(PaymentSubmission.status == PaymentSubmissionStatus(status_filter))
        else:
            q = q.filter(
                PaymentSubmission.status.in_(
                    [PaymentSubmissionStatus.approved, PaymentSubmissionStatus.rejected]
                )
            )
        if start_utc:
            q = q.filter(PaymentSubmission.submitted_at >= start_utc)
        if end_utc:
            q = q.filter(PaymentSubmission.submitted_at < end_utc)

        subs = q.order_by(PaymentSubmission.submitted_at.desc()).limit(MAX_EXPORT_ROWS).all()
        return [
            {
                "id": p.id,
                "member_name": p.member_user.display_name if p.member_user else "",
                "subscription": p.obligation.subscription_name_snapshot if p.obligation else "",
                "amount": str(p.amount),
                "currency": p.currency,
                "status": p.status.value,
                "receipt_number": p.receipt_number or "",
                "rejection_reason": p.rejection_reason or "",
                "reviewed_by": p.reviewer_user.display_name if p.reviewer_user else "",
                "submitted_at": p.submitted_at.isoformat(),
            }
            for p in subs
        ]

    if report_type == "subscriptions":
        subs_list = (
            db.query(Subscription)
            .filter(Subscription.group_id == group_id)
            .order_by(Subscription.name.asc())
            .all()
        )
        obs = db.query(BillingObligation).filter(BillingObligation.group_id == group_id).all()
        rows: list[dict[str, Any]] = []
        for s in subs_list:
            sub_obs = [o for o in obs if o.subscription_id == s.id]
            collected = sum((o.amount for o in sub_obs if o.status == ObligationStatus.paid), Decimal("0.00"))
            pending = sum((o.amount for o in sub_obs if o.status == ObligationStatus.pending), Decimal("0.00"))
            overdue = sum((o.amount for o in sub_obs if o.status == ObligationStatus.overdue), Decimal("0.00"))
            waived = sum((o.amount for o in sub_obs if o.status == ObligationStatus.waived), Decimal("0.00"))
            expected = collected + pending + overdue + waived
            rows.append(
                SubscriptionReportRow(
                    subscription_id=s.id,
                    name=s.name,
                    provider=s.provider,
                    status=s.status.value,
                    expected=expected,
                    collected=collected,
                    pending=pending,
                    overdue=overdue,
                    waived=waived,
                ).model_dump(mode="json")
            )
        return rows

    # member-balances
    members = (
        db.query(GroupMembership, User)
        .join(User, User.id == GroupMembership.user_id)
        .filter(GroupMembership.group_id == group_id)
        .order_by(User.display_name.asc())
        .all()
    )
    obs = db.query(BillingObligation).filter(BillingObligation.group_id == group_id).all()
    m_rows: list[dict[str, Any]] = []
    for m, u in members:
        m_obs = [o for o in obs if o.member_user_id == u.id]
        collected = sum((o.amount for o in m_obs if o.status == ObligationStatus.paid), Decimal("0.00"))
        pending = sum((o.amount for o in m_obs if o.status == ObligationStatus.pending), Decimal("0.00"))
        overdue = sum((o.amount for o in m_obs if o.status == ObligationStatus.overdue), Decimal("0.00"))
        waived = sum((o.amount for o in m_obs if o.status == ObligationStatus.waived), Decimal("0.00"))
        expected = collected + pending + overdue + waived
        m_rows.append(
            MemberBalanceReportRow(
                member_user_id=u.id,
                display_name=u.display_name,
                email=u.email,
                role=m.role.value,
                status=m.status.value,
                expected=expected,
                collected=collected,
                pending=pending,
                overdue=overdue,
                waived=waived,
            ).model_dump(mode="json")
        )
    return m_rows


@router.get("/reports/{report_type}", response_model=ReportResponse)
def get_report(
    group_id: str,
    report_type: ReportType,
    status_filter: str | None = Query(default=None, alias="status"),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    rows = _build_report_rows(
        db=db,
        group_id=group_id,
        report_type=report_type,
        status_filter=status_filter,
        date_from=date_from,
        date_to=date_to,
    )
    return ReportResponse(report_type=report_type, total=len(rows), rows=rows)


@router.get("/reports/{report_type}/export.csv")
def export_report_csv(
    group_id: str,
    report_type: ReportType,
    status_filter: str | None = Query(default=None, alias="status"),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    rows = _build_report_rows(
        db=db,
        group_id=group_id,
        report_type=report_type,
        status_filter=status_filter,
        date_from=date_from,
        date_to=date_to,
    )

    if rows:
        headers = list(rows[0].keys())
        csv_rows = [[r[h] for h in headers] for r in rows]
    else:
        headers = ["message"]
        csv_rows = [["No matching records"]]

    csv_content = build_safe_csv(headers, csv_rows)

    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=current_user.id,
            action="export.csv.download",
            target_type="report_export",
            target_id=report_type,
            metadata_json={
                "report_type": report_type,
                "row_count": len(rows),
                "status_filter": status_filter,
                "date_from": date_from.isoformat() if date_from else None,
                "date_to": date_to.isoformat() if date_to else None,
            },
        )
    )
    db.commit()

    today_str = today_in_business_tz().isoformat()
    filename = f"subtrack-{report_type}-{today_str}.csv"
    return Response(
        content=csv_content,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/net-balances", response_model=NetBalancesResponse)
def get_net_balances(
    group_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    if membership.role.value == "viewer":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Viewers cannot access individual net balances.",
        )

    group = db.get(Group, group_id)
    open_obs = (
        db.query(BillingObligation)
        .filter(
            BillingObligation.group_id == group_id,
            BillingObligation.status.in_([ObligationStatus.pending, ObligationStatus.overdue]),
        )
        .all()
    )
    subs_by_id = {
        s.id: s
        for s in db.query(Subscription).filter(Subscription.group_id == group_id).all()
    }
    users_by_id = {
        u.id: u.display_name
        for m, u in db.query(GroupMembership, User)
        .join(User, User.id == GroupMembership.user_id)
        .filter(GroupMembership.group_id == group_id)
        .all()
    }

    # Compute net balance per user: positive = owed money (creditor), negative = owes money (debtor)
    net: dict[str, Decimal] = defaultdict(lambda: Decimal("0.00"))
    for ob in open_obs:
        sub = subs_by_id.get(ob.subscription_id)
        payer_id = (sub.paid_by_user_id or sub.created_by) if sub else (group.created_by if group else ob.member_user_id)
        if payer_id == ob.member_user_id:
            continue
        net[ob.member_user_id] -= ob.amount
        net[payer_id] += ob.amount

    debtors = sorted(
        [(uid, -bal) for uid, bal in net.items() if bal < Decimal("0.00")],
        key=lambda x: x[1],
        reverse=True,
    )
    creditors = sorted(
        [(uid, bal) for uid, bal in net.items() if bal > Decimal("0.00")],
        key=lambda x: x[1],
        reverse=True,
    )

    transfers: list[NetBalanceTransfer] = []
    i = j = 0
    while i < len(debtors) and j < len(creditors):
        d_uid, d_amt = debtors[i]
        c_uid, c_amt = creditors[j]
        settle = min(d_amt, c_amt)
        if settle > Decimal("0.00"):
            transfers.append(
                NetBalanceTransfer(
                    from_user_id=d_uid,
                    from_name=users_by_id.get(d_uid, "Member"),
                    to_user_id=c_uid,
                    to_name=users_by_id.get(c_uid, "Member"),
                    amount=settle,
                )
            )
        debtors[i] = (d_uid, d_amt - settle)
        creditors[j] = (c_uid, c_amt - settle)
        if debtors[i][1] <= Decimal("0.00"):
            i += 1
        if creditors[j][1] <= Decimal("0.00"):
            j += 1

    return NetBalancesResponse(
        group_id=group_id,
        currency=group.currency if group else "INR",
        transfers=transfers,
    )
