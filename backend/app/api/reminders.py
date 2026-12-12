from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_active_membership, get_current_user, require_group_admin
from app.core.database import get_db
from app.models.audit_log import AuditLog
from app.models.billing import BillingObligation, ObligationStatus
from app.models.group import GroupMembership, GroupRole, MembershipStatus
from app.models.reminder import (
    GroupReminderSettings,
    ManualReminderRequest,
    Notification,
    ReminderDelivery,
    ReminderDeliveryStatus,
    ReminderTriggerType,
)
from app.models.user import User
from app.schemas.reminder import (
    EligibleObligationResponse,
    ManualReminderSendRequest,
    ManualReminderSendResponse,
    MyNotificationsResponse,
    NotificationResponse,
    ReminderDeliveryResponse,
    ReminderSettingsResponse,
    ReminderSettingsUpdateRequest,
)
from app.services.billing_service import apply_overdue_transitions, today_in_business_tz
from app.services.reminder_service import (
    _format_notification_copy,
    get_effective_reminder_settings,
    has_pending_verification_submission,
)

router = APIRouter(prefix="/groups/{group_id}", tags=["reminders"])


def _serialize_delivery(d: ReminderDelivery) -> ReminderDeliveryResponse:
    return ReminderDeliveryResponse(
        id=d.id,
        group_id=d.group_id,
        obligation_id=d.obligation_id,
        subscription_name_snapshot=(
            d.obligation.subscription_name_snapshot if d.obligation else ""
        ),
        recipient_user_id=d.recipient_user_id,
        recipient_display_name=d.recipient_user.display_name if d.recipient_user else "",
        channel=d.channel,
        trigger_type=d.trigger_type,
        schedule_date_ist=d.schedule_date_ist,
        status=d.status,
        initiated_by_name=d.initiator_user.display_name if d.initiator_user else None,
        sent_at=d.sent_at,
    )


@router.get("/reminder-settings", response_model=ReminderSettingsResponse)
def get_reminder_settings(
    group_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    row = (
        db.query(GroupReminderSettings)
        .filter(GroupReminderSettings.group_id == group_id)
        .first()
    )
    enabled, before_days, on_due, overdue_interval = get_effective_reminder_settings(
        db, group_id
    )
    return ReminderSettingsResponse(
        group_id=group_id,
        enabled=enabled,
        before_due_days=before_days,
        on_due_date=on_due,
        overdue_interval_days=overdue_interval,
        updated_at=row.updated_at if row else None,
    )


@router.put("/reminder-settings", response_model=ReminderSettingsResponse)
def update_reminder_settings(
    group_id: str,
    payload: ReminderSettingsUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    row = (
        db.query(GroupReminderSettings)
        .filter(GroupReminderSettings.group_id == group_id)
        .first()
    )
    if row:
        row.enabled = payload.enabled
        row.before_due_days = payload.before_due_days
        row.on_due_date = payload.on_due_date
        row.overdue_interval_days = payload.overdue_interval_days
        row.updated_by = current_user.id
    else:
        row = GroupReminderSettings(
            group_id=group_id,
            enabled=payload.enabled,
            before_due_days=payload.before_due_days,
            on_due_date=payload.on_due_date,
            overdue_interval_days=payload.overdue_interval_days,
            updated_by=current_user.id,
        )
        db.add(row)

    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=current_user.id,
            action="group.reminder_settings.update",
            target_type="group_reminder_settings",
            target_id=group_id,
            metadata_json={
                "enabled": payload.enabled,
                "before_due_days": payload.before_due_days,
                "on_due_date": payload.on_due_date,
                "overdue_interval_days": payload.overdue_interval_days,
            },
        )
    )
    db.commit()
    db.refresh(row)
    return ReminderSettingsResponse(
        group_id=row.group_id,
        enabled=row.enabled,
        before_due_days=list(row.before_due_days),
        on_due_date=row.on_due_date,
        overdue_interval_days=row.overdue_interval_days,
        updated_at=row.updated_at,
    )


@router.get("/reminder-eligible-obligations", response_model=list[EligibleObligationResponse])
def list_reminder_eligible_obligations(
    group_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    apply_overdue_transitions(db, group_id=group_id)

    active_member_ids = {
        row.user_id
        for row in db.query(GroupMembership.user_id)
        .filter(
            GroupMembership.group_id == group_id,
            GroupMembership.status == MembershipStatus.active,
        )
        .all()
    }

    rows = (
        db.query(BillingObligation)
        .options(joinedload(BillingObligation.member_user))
        .filter(
            BillingObligation.group_id == group_id,
            BillingObligation.status.in_([ObligationStatus.pending, ObligationStatus.overdue]),
        )
        .order_by(BillingObligation.due_date.asc())
        .all()
    )

    result: list[EligibleObligationResponse] = []
    for ob in rows:
        suppression: str | None = None
        if ob.member_user_id not in active_member_ids:
            suppression = "Member is not active"
        elif has_pending_verification_submission(db, ob.id):
            suppression = "Payment pending verification"

        result.append(
            EligibleObligationResponse(
                obligation_id=ob.id,
                member_user_id=ob.member_user_id,
                member_display_name=ob.member_user.display_name if ob.member_user else "",
                member_email=ob.member_user.email if ob.member_user else "",
                subscription_name_snapshot=ob.subscription_name_snapshot,
                amount=ob.amount,
                currency=ob.currency,
                due_date=ob.due_date,
                status=ob.status,
                eligible=suppression is None,
                suppression_reason=suppression,
            )
        )
    return result


@router.get("/reminder-history", response_model=list[ReminderDeliveryResponse])
def list_reminder_history(
    group_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    rows = (
        db.query(ReminderDelivery)
        .options(
            joinedload(ReminderDelivery.obligation),
            joinedload(ReminderDelivery.recipient_user),
            joinedload(ReminderDelivery.initiator_user),
        )
        .filter(ReminderDelivery.group_id == group_id)
        .order_by(ReminderDelivery.sent_at.desc())
        .limit(100)
        .all()
    )
    return [_serialize_delivery(r) for r in rows]


def _load_batch_response(
    db: Session, batch: ManualReminderRequest, *, replay: bool
) -> ManualReminderSendResponse:
    if batch.delivery_ids:
        rows = (
            db.query(ReminderDelivery)
            .options(
                joinedload(ReminderDelivery.obligation),
                joinedload(ReminderDelivery.recipient_user),
                joinedload(ReminderDelivery.initiator_user),
            )
            .filter(ReminderDelivery.id.in_(batch.delivery_ids))
            .order_by(ReminderDelivery.sent_at.asc())
            .all()
        )
    else:
        rows = []
    return ManualReminderSendResponse(
        sent_count=batch.sent_count,
        skipped_count=batch.skipped_count,
        idempotent_replay=replay,
        deliveries=[_serialize_delivery(r) for r in rows],
    )


@router.post("/reminders/send", response_model=ManualReminderSendResponse)
def send_manual_reminders(
    group_id: str,
    payload: ManualReminderSendRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    existing_batch = (
        db.query(ManualReminderRequest)
        .filter(
            ManualReminderRequest.group_id == group_id,
            ManualReminderRequest.idempotency_key == payload.idempotency_key,
        )
        .first()
    )
    if existing_batch:
        return _load_batch_response(db, existing_batch, replay=True)

    today_ist = today_in_business_tz()
    apply_overdue_transitions(db, group_id=group_id, today_ist=today_ist)

    active_member_ids = {
        row.user_id
        for row in db.query(GroupMembership.user_id)
        .filter(
            GroupMembership.group_id == group_id,
            GroupMembership.status == MembershipStatus.active,
        )
        .all()
    }

    unique_ob_ids = list(dict.fromkeys(payload.obligation_ids))
    created_delivery_ids: list[str] = []
    skipped = 0

    try:
        for ob_id in unique_ob_ids:
            ob = (
                db.query(BillingObligation)
                .filter(
                    BillingObligation.id == ob_id,
                    BillingObligation.group_id == group_id,
                )
                .first()
            )
            if (
                not ob
                or ob.status not in (ObligationStatus.pending, ObligationStatus.overdue)
                or ob.member_user_id not in active_member_ids
                or has_pending_verification_submission(db, ob.id)
            ):
                skipped += 1
                continue

            title, body = _format_notification_copy(ob, today_ist)
            notif = Notification(
                group_id=group_id,
                recipient_user_id=ob.member_user_id,
                obligation_id=ob.id,
                category="payment_reminder",
                title=title,
                body=body,
            )
            db.add(notif)
            db.flush()

            delivery = ReminderDelivery(
                group_id=group_id,
                obligation_id=ob.id,
                recipient_user_id=ob.member_user_id,
                notification_id=notif.id,
                channel="in_app",
                trigger_type=ReminderTriggerType.manual,
                schedule_date_ist=today_ist,
                idempotency_key=f"manual:{group_id}:{payload.idempotency_key}:{ob.id}",
                status=ReminderDeliveryStatus.sent,
                initiated_by=current_user.id,
            )
            db.add(delivery)
            db.flush()
            created_delivery_ids.append(delivery.id)

        batch = ManualReminderRequest(
            group_id=group_id,
            idempotency_key=payload.idempotency_key,
            requested_by=current_user.id,
            obligation_ids=unique_ob_ids,
            sent_count=len(created_delivery_ids),
            skipped_count=skipped,
            delivery_ids=created_delivery_ids,
        )
        db.add(batch)
        db.flush()

        db.add(
            AuditLog(
                group_id=group_id,
                actor_id=current_user.id,
                action="reminder.in_app.manual_send",
                target_type="manual_reminder_request",
                target_id=batch.id,
                metadata_json={
                    "sent_count": len(created_delivery_ids),
                    "skipped_count": skipped,
                    "channel": "in_app",
                },
            )
        )
        db.commit()
        db.refresh(batch)
        return _load_batch_response(db, batch, replay=False)
    except IntegrityError:
        db.rollback()
        winning_batch = (
            db.query(ManualReminderRequest)
            .filter(
                ManualReminderRequest.group_id == group_id,
                ManualReminderRequest.idempotency_key == payload.idempotency_key,
            )
            .first()
        )
        if winning_batch:
            return _load_batch_response(db, winning_batch, replay=True)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate manual reminder request.",
        )


@router.get("/my-notifications", response_model=MyNotificationsResponse)
def list_my_notifications(
    group_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    if membership.role == GroupRole.viewer:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Viewers cannot access obligation notifications.",
        )

    rows = (
        db.query(Notification)
        .filter(
            Notification.group_id == group_id,
            Notification.recipient_user_id == current_user.id,
        )
        .order_by(Notification.created_at.desc())
        .limit(100)
        .all()
    )
    unread_count = sum(1 for r in rows if r.read_at is None)
    return MyNotificationsResponse(
        unread_count=unread_count,
        notifications=[
            NotificationResponse(
                id=r.id,
                group_id=r.group_id,
                obligation_id=r.obligation_id,
                category=r.category,
                title=r.title,
                body=r.body,
                read_at=r.read_at,
                created_at=r.created_at,
            )
            for r in rows
        ],
    )


@router.post(
    "/my-notifications/{notification_id}/read",
    response_model=NotificationResponse,
)
def mark_notification_read(
    group_id: str,
    notification_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    if membership.role == GroupRole.viewer:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Viewers cannot access obligation notifications.",
        )

    notif = (
        db.query(Notification)
        .filter(
            Notification.id == notification_id,
            Notification.group_id == group_id,
        )
        .first()
    )
    if not notif:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found in this group.",
        )
    if notif.recipient_user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only mark your own notifications as read.",
        )

    if notif.read_at is None:
        notif.read_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(notif)

    return NotificationResponse(
        id=notif.id,
        group_id=notif.group_id,
        obligation_id=notif.obligation_id,
        category=notif.category,
        title=notif.title,
        body=notif.body,
        read_at=notif.read_at,
        created_at=notif.created_at,
    )


@router.post("/my-notifications/read-all")
def mark_all_notifications_read(
    group_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    if membership.role == GroupRole.viewer:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Viewers cannot access obligation notifications.",
        )

    now = datetime.now(timezone.utc)
    updated = (
        db.query(Notification)
        .filter(
            Notification.group_id == group_id,
            Notification.recipient_user_id == current_user.id,
            Notification.read_at.is_(None),
        )
        .update({"read_at": now})
    )
    db.commit()
    return {"marked_read": updated}
