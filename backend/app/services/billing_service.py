import calendar
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog
from app.models.billing import BillingObligation, ObligationStatus
from app.models.subscription import BillingFrequency, Subscription

BUSINESS_TIMEZONE = ZoneInfo("Asia/Kolkata")


def today_in_business_tz() -> date:
    return datetime.now(BUSINESS_TIMEZONE).date()


def add_one_month(d: date) -> date:
    if d.month == 12:
        year, month = d.year + 1, 1
    else:
        year, month = d.year, d.month + 1
    last_day = calendar.monthrange(year, month)[1]
    return date(year, month, min(d.day, last_day))


def add_one_year(d: date) -> date:
    year = d.year + 1
    last_day = calendar.monthrange(year, d.month)[1]
    return date(year, d.month, min(d.day, last_day))


def compute_billing_period(sub: Subscription) -> tuple[date, date, date]:
    """Compute deterministic (period_start, period_end, due_date) in Asia/Kolkata business dates."""
    period_start = sub.next_renewal_date
    if sub.billing_frequency == BillingFrequency.monthly:
        period_end = add_one_month(period_start) - timedelta(days=1)
    elif sub.billing_frequency == BillingFrequency.annual:
        period_end = add_one_year(period_start) - timedelta(days=1)
    elif sub.billing_frequency == BillingFrequency.custom:
        days = sub.custom_interval_days or 1
        period_end = period_start + timedelta(days=max(1, days) - 1)
    else:
        period_end = add_one_month(period_start) - timedelta(days=1)

    due_date = period_start
    return period_start, period_end, due_date


def apply_overdue_transitions(
    db: Session,
    *,
    group_id: str,
    today_ist: date | None = None,
) -> int:
    """Explicitly transition unpaid pending obligations past due_date (IST) to overdue."""
    cutoff = today_ist or today_in_business_tz()
    pending_past_due = (
        db.query(BillingObligation)
        .filter(
            BillingObligation.group_id == group_id,
            BillingObligation.status == ObligationStatus.pending,
            BillingObligation.due_date < cutoff,
        )
        .all()
    )
    if not pending_past_due:
        return 0

    now = datetime.now(timezone.utc)
    for ob in pending_past_due:
        ob.status = ObligationStatus.overdue
        ob.updated_at = now
        db.add(
            AuditLog(
                group_id=group_id,
                actor_id=None,
                action="billing.obligation.overdue",
                target_type="billing_obligation",
                target_id=ob.id,
                metadata_json={
                    "due_date": ob.due_date.isoformat(),
                    "evaluated_date_ist": cutoff.isoformat(),
                },
            )
        )
    db.commit()
    return len(pending_past_due)
