import uuid
from datetime import date, datetime, timezone

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.models.audit_log import AuditLog
from app.models.billing import BillingObligation, ObligationStatus
from app.models.group import Group, GroupMembership, MembershipStatus
from app.models.payment import PaymentSubmission, PaymentSubmissionStatus
from app.models.reminder import (
    GroupReminderSettings,
    Notification,
    ReminderDelivery,
    ReminderDeliveryStatus,
    ReminderTriggerType,
)
from app.services.billing_service import apply_overdue_transitions, today_in_business_tz


def get_effective_reminder_settings(
    db: Session, group_id: str
) -> tuple[bool, list[int], bool, int]:
    row = (
        db.query(GroupReminderSettings)
        .filter(GroupReminderSettings.group_id == group_id)
        .first()
    )
    if not row:
        return True, [5, 2], True, 2
    return row.enabled, list(row.before_due_days), row.on_due_date, row.overdue_interval_days


def should_remind_on_date(
    *,
    due_date: date,
    today_ist: date,
    before_due_days: list[int],
    on_due_date: bool,
    overdue_interval_days: int,
) -> bool:
    days_until_due = (due_date - today_ist).days
    if days_until_due > 0:
        return days_until_due in before_due_days
    if days_until_due == 0:
        return on_due_date
    overdue_days = -days_until_due
    return overdue_interval_days >= 1 and (overdue_days % overdue_interval_days == 0)


def has_pending_verification_submission(db: Session, obligation_id: str) -> bool:
    return (
        db.query(PaymentSubmission.id)
        .filter(
            PaymentSubmission.obligation_id == obligation_id,
            PaymentSubmission.status == PaymentSubmissionStatus.pending_verification,
        )
        .first()
        is not None
    )


def _format_notification_copy(ob: BillingObligation, today_ist: date) -> tuple[str, str]:
    amount_str = f"₹{ob.amount:.0f}" if ob.amount == ob.amount.to_integral_value() else f"₹{ob.amount:.2f}"
    days_until = (ob.due_date - today_ist).days
    if days_until < 0:
        title = f"Overdue share: {ob.subscription_name_snapshot}"
        body = (
            f"Your {amount_str} share for {ob.subscription_name_snapshot} was due on "
            f"{ob.due_date.strftime('%d %b %Y')}."
        )
    elif days_until == 0:
        title = f"Due today: {ob.subscription_name_snapshot}"
        body = f"Your {amount_str} share for {ob.subscription_name_snapshot} is due today."
    else:
        title = f"Upcoming share: {ob.subscription_name_snapshot}"
        body = (
            f"Your {amount_str} share for {ob.subscription_name_snapshot} is due in "
            f"{days_until} day{'s' if days_until != 1 else ''} ({ob.due_date.strftime('%d %b %Y')})."
        )
    return title, body


def deliver_in_app_reminder(
    db: Session,
    *,
    obligation: BillingObligation,
    trigger_type: ReminderTriggerType,
    schedule_date_ist: date,
    idempotency_key: str,
    initiated_by: str | None = None,
) -> ReminderDelivery | None:
    existing = (
        db.query(ReminderDelivery)
        .filter(ReminderDelivery.idempotency_key == idempotency_key)
        .first()
    )
    if existing:
        return None

    title, body = _format_notification_copy(obligation, schedule_date_ist)
    notification = Notification(
        group_id=obligation.group_id,
        recipient_user_id=obligation.member_user_id,
        obligation_id=obligation.id,
        category="payment_reminder",
        title=title,
        body=body,
    )
    delivery = ReminderDelivery(
        group_id=obligation.group_id,
        obligation_id=obligation.id,
        recipient_user_id=obligation.member_user_id,
        channel="in_app",
        trigger_type=trigger_type,
        schedule_date_ist=schedule_date_ist,
        idempotency_key=idempotency_key,
        status=ReminderDeliveryStatus.sent,
        initiated_by=initiated_by,
    )

    try:
        db.add(notification)
        db.flush()
        delivery.notification_id = notification.id
        db.add(delivery)
        db.add(
            AuditLog(
                group_id=obligation.group_id,
                actor_id=initiated_by,
                action="reminder.in_app.sent",
                target_type="reminder_delivery",
                target_id=delivery.id,
                metadata_json={
                    "obligation_id": obligation.id,
                    "trigger_type": trigger_type.value,
                    "channel": "in_app",
                    "schedule_date_ist": schedule_date_ist.isoformat(),
                },
            )
        )
        db.commit()
        db.refresh(delivery)
        return delivery
    except IntegrityError:
        db.rollback()
        return None


def run_scheduled_reminders(
    db: Session,
    *,
    today_ist: date | None = None,
) -> dict[str, int]:
    """Evaluate all groups in Asia/Kolkata and send due in-app reminders idempotently."""
    eval_date = today_ist or today_in_business_tz()
    sent_count = 0
    suppressed_count = 0

    groups = db.query(Group).all()
    for group in groups:
        apply_overdue_transitions(db, group_id=group.id, today_ist=eval_date)
        enabled, before_due_days, on_due_date, overdue_interval_days = (
            get_effective_reminder_settings(db, group.id)
        )
        if not enabled:
            continue

        active_member_ids = {
            row.user_id
            for row in db.query(GroupMembership.user_id)
            .filter(
                GroupMembership.group_id == group.id,
                GroupMembership.status == MembershipStatus.active,
            )
            .all()
        }

        open_obligations = (
            db.query(BillingObligation)
            .options(joinedload(BillingObligation.member_user))
            .filter(
                BillingObligation.group_id == group.id,
                BillingObligation.status.in_([ObligationStatus.pending, ObligationStatus.overdue]),
            )
            .all()
        )

        for ob in open_obligations:
            if ob.member_user_id not in active_member_ids:
                continue

            if not should_remind_on_date(
                due_date=ob.due_date,
                today_ist=eval_date,
                before_due_days=before_due_days,
                on_due_date=on_due_date,
                overdue_interval_days=overdue_interval_days,
            ):
                continue

            if has_pending_verification_submission(db, ob.id):
                suppressed_count += 1
                continue

            idem_key = f"sched:{ob.id}:{eval_date.isoformat()}"
            delivered = deliver_in_app_reminder(
                db,
                obligation=ob,
                trigger_type=ReminderTriggerType.scheduled,
                schedule_date_ist=eval_date,
                idempotency_key=idem_key,
                initiated_by=None,
            )
            if delivered is not None:
                sent_count += 1

    return {"sent": sent_count, "suppressed": suppressed_count}


def generate_manual_idempotency_key(obligation_id: str) -> str:
    return f"manual:{obligation_id}:{uuid.uuid4()}"
