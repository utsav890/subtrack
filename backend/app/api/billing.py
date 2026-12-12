from datetime import date, datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_active_membership, get_current_user, require_group_admin
from app.core.database import get_db
from app.models.audit_log import AuditLog
from app.models.billing import BillingCycle, BillingObligation, ObligationStatus
from app.models.group import GroupMembership, GroupRole, MembershipStatus
from app.models.subscription import Subscription, SubscriptionAssignment, SubscriptionStatus
from app.models.user import User
from app.schemas.billing import (
    BillingCycleGenerateResponse,
    BillingObligationResponse,
    BillingSummaryResponse,
    ObligationReasonRequest,
)
from app.services.billing_service import (
    apply_overdue_transitions,
    compute_billing_period,
    today_in_business_tz,
)

router = APIRouter(prefix="/groups/{group_id}", tags=["billing"])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _serialize_obligation(ob: BillingObligation) -> BillingObligationResponse:
    return BillingObligationResponse(
        id=ob.id,
        group_id=ob.group_id,
        subscription_id=ob.subscription_id,
        billing_cycle_id=ob.billing_cycle_id,
        member_user_id=ob.member_user_id,
        member_display_name=ob.member_user.display_name if ob.member_user else "",
        member_email=ob.member_user.email if ob.member_user else "",
        subscription_name_snapshot=ob.subscription_name_snapshot,
        provider_snapshot=ob.provider_snapshot,
        billing_period_start=ob.billing_period_start,
        billing_period_end=ob.billing_period_end,
        amount=ob.amount,
        currency=ob.currency,
        due_date=ob.due_date,
        status=ob.status,
        status_reason=ob.status_reason,
        created_at=ob.created_at,
        updated_at=ob.updated_at,
        settled_at=ob.settled_at,
    )


def _load_cycle_obligations(cycle_id: str, db: Session) -> list[BillingObligation]:
    return (
        db.query(BillingObligation)
        .options(joinedload(BillingObligation.member_user))
        .filter(BillingObligation.billing_cycle_id == cycle_id)
        .order_by(BillingObligation.created_at.asc())
        .all()
    )


@router.post(
    "/subscriptions/{subscription_id}/billing-cycles/generate",
    response_model=BillingCycleGenerateResponse,
)
def generate_billing_cycle(
    group_id: str,
    subscription_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    sub = (
        db.query(Subscription)
        .options(joinedload(Subscription.assignments))
        .filter(Subscription.id == subscription_id, Subscription.group_id == group_id)
        .first()
    )
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subscription not found in this group.",
        )
    if sub.status != SubscriptionStatus.active:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Billing cycles can only be generated for active subscriptions.",
        )

    period_start, period_end, due_date = compute_billing_period(sub)
    generation_key = f"{sub.id}:{period_start.isoformat()}:{period_end.isoformat()}"

    # Idempotent check before attempting insert
    existing_cycle = (
        db.query(BillingCycle)
        .filter(
            BillingCycle.subscription_id == sub.id,
            BillingCycle.period_start == period_start,
            BillingCycle.period_end == period_end,
        )
        .first()
    )
    if existing_cycle:
        apply_overdue_transitions(db, group_id=group_id)
        obs = _load_cycle_obligations(existing_cycle.id, db)
        return BillingCycleGenerateResponse(
            cycle_id=existing_cycle.id,
            group_id=existing_cycle.group_id,
            subscription_id=existing_cycle.subscription_id,
            period_start=existing_cycle.period_start,
            period_end=existing_cycle.period_end,
            generated_at=existing_cycle.generated_at,
            idempotent_replay=True,
            obligations_count=len(obs),
            obligations=[_serialize_obligation(o) for o in obs],
        )

    # Filter assignments to active members of the same group
    active_member_ids = {
        row.user_id
        for row in db.query(GroupMembership.user_id)
        .filter(
            GroupMembership.group_id == group_id,
            GroupMembership.status == MembershipStatus.active,
        )
        .all()
    }
    eligible_assignments = [
        a for a in sub.assignments if a.member_user_id in active_member_ids
    ]
    if not eligible_assignments:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No active group member assignments exist for this subscription.",
        )

    today_ist = today_in_business_tz()
    initial_status = (
        ObligationStatus.overdue if due_date < today_ist else ObligationStatus.pending
    )

    cycle = BillingCycle(
        group_id=group_id,
        subscription_id=sub.id,
        period_start=period_start,
        period_end=period_end,
        generation_key=generation_key,
        generated_by=current_user.id,
    )
    try:
        db.add(cycle)
        db.flush()

        for a in eligible_assignments:
            db.add(
                BillingObligation(
                    group_id=group_id,
                    subscription_id=sub.id,
                    billing_cycle_id=cycle.id,
                    member_user_id=a.member_user_id,
                    subscription_name_snapshot=sub.name,
                    provider_snapshot=sub.provider,
                    billing_period_start=period_start,
                    billing_period_end=period_end,
                    amount=a.contribution_amount,
                    currency=sub.currency,
                    due_date=due_date,
                    status=initial_status,
                )
            )

        db.add(
            AuditLog(
                group_id=group_id,
                actor_id=current_user.id,
                action="billing.cycle.generate",
                target_type="billing_cycle",
                target_id=cycle.id,
                metadata_json={
                    "subscription_id": sub.id,
                    "period_start": period_start.isoformat(),
                    "period_end": period_end.isoformat(),
                    "obligations_count": len(eligible_assignments),
                },
            )
        )
        db.commit()
    except IntegrityError:
        db.rollback()
        existing_cycle = (
            db.query(BillingCycle)
            .filter(
                BillingCycle.subscription_id == sub.id,
                BillingCycle.period_start == period_start,
                BillingCycle.period_end == period_end,
            )
            .one()
        )
        obs = _load_cycle_obligations(existing_cycle.id, db)
        return BillingCycleGenerateResponse(
            cycle_id=existing_cycle.id,
            group_id=existing_cycle.group_id,
            subscription_id=existing_cycle.subscription_id,
            period_start=existing_cycle.period_start,
            period_end=existing_cycle.period_end,
            generated_at=existing_cycle.generated_at,
            idempotent_replay=True,
            obligations_count=len(obs),
            obligations=[_serialize_obligation(o) for o in obs],
        )

    obs = _load_cycle_obligations(cycle.id, db)
    return BillingCycleGenerateResponse(
        cycle_id=cycle.id,
        group_id=cycle.group_id,
        subscription_id=cycle.subscription_id,
        period_start=cycle.period_start,
        period_end=cycle.period_end,
        generated_at=cycle.generated_at,
        idempotent_replay=False,
        obligations_count=len(obs),
        obligations=[_serialize_obligation(o) for o in obs],
    )


@router.get("/billing-obligations", response_model=list[BillingObligationResponse])
def list_billing_obligations(
    group_id: str,
    status_filter: ObligationStatus | None = Query(default=None, alias="status"),
    subscription_id: str | None = Query(default=None),
    period_start: date | None = Query(default=None),
    member_user_id: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    apply_overdue_transitions(db, group_id=group_id)

    query = (
        db.query(BillingObligation)
        .options(joinedload(BillingObligation.member_user))
        .filter(BillingObligation.group_id == group_id)
    )
    if status_filter is not None:
        query = query.filter(BillingObligation.status == status_filter)
    if subscription_id is not None:
        query = query.filter(BillingObligation.subscription_id == subscription_id)
    if period_start is not None:
        query = query.filter(BillingObligation.billing_period_start == period_start)
    if member_user_id is not None:
        query = query.filter(BillingObligation.member_user_id == member_user_id)

    rows = query.order_by(
        BillingObligation.due_date.desc(), BillingObligation.created_at.asc()
    ).all()
    return [_serialize_obligation(r) for r in rows]


@router.get("/my-billing-obligations", response_model=list[BillingObligationResponse])
def list_my_billing_obligations(
    group_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    if membership.role == GroupRole.viewer:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Viewers cannot access individual billing obligations.",
        )

    apply_overdue_transitions(db, group_id=group_id)

    rows = (
        db.query(BillingObligation)
        .options(joinedload(BillingObligation.member_user))
        .filter(
            BillingObligation.group_id == group_id,
            BillingObligation.member_user_id == current_user.id,
        )
        .order_by(BillingObligation.due_date.asc(), BillingObligation.created_at.asc())
        .all()
    )
    return [_serialize_obligation(r) for r in rows]


@router.get(
    "/billing-obligations/{obligation_id}",
    response_model=BillingObligationResponse,
)
def get_billing_obligation(
    group_id: str,
    obligation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    if membership.role == GroupRole.viewer:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Viewers cannot access individual billing obligations.",
        )

    apply_overdue_transitions(db, group_id=group_id)

    ob = (
        db.query(BillingObligation)
        .options(joinedload(BillingObligation.member_user))
        .filter(
            BillingObligation.id == obligation_id,
            BillingObligation.group_id == group_id,
        )
        .first()
    )
    if not ob:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Billing obligation not found in this group.",
        )

    if membership.role == GroupRole.member and ob.member_user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only view your own billing obligations.",
        )

    return _serialize_obligation(ob)


def _override_obligation_status(
    *,
    group_id: str,
    obligation_id: str,
    target_status: ObligationStatus,
    reason: str,
    actor: User,
    db: Session,
) -> BillingObligationResponse:
    ob = (
        db.query(BillingObligation)
        .options(joinedload(BillingObligation.member_user))
        .filter(
            BillingObligation.id == obligation_id,
            BillingObligation.group_id == group_id,
        )
        .first()
    )
    if not ob:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Billing obligation not found in this group.",
        )

    if ob.status not in (ObligationStatus.pending, ObligationStatus.overdue):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot {target_status.value} an obligation with status '{ob.status.value}'.",
        )

    now = _utcnow()
    prev_status = ob.status.value
    ob.status = target_status
    ob.status_reason = reason
    if target_status == ObligationStatus.waived:
        ob.settled_at = now

    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=actor.id,
            action=f"billing.obligation.{target_status.value}",
            target_type="billing_obligation",
            target_id=ob.id,
            metadata_json={
                "previous_status": prev_status,
                "new_status": target_status.value,
                "reason": reason,
            },
        )
    )
    db.commit()
    db.refresh(ob)
    return _serialize_obligation(ob)


@router.post(
    "/billing-obligations/{obligation_id}/waive",
    response_model=BillingObligationResponse,
)
def waive_billing_obligation(
    group_id: str,
    obligation_id: str,
    payload: ObligationReasonRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)
    return _override_obligation_status(
        group_id=group_id,
        obligation_id=obligation_id,
        target_status=ObligationStatus.waived,
        reason=payload.reason,
        actor=current_user,
        db=db,
    )


@router.post(
    "/billing-obligations/{obligation_id}/cancel",
    response_model=BillingObligationResponse,
)
def cancel_billing_obligation(
    group_id: str,
    obligation_id: str,
    payload: ObligationReasonRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)
    return _override_obligation_status(
        group_id=group_id,
        obligation_id=obligation_id,
        target_status=ObligationStatus.cancelled,
        reason=payload.reason,
        actor=current_user,
        db=db,
    )


@router.get("/billing-summary", response_model=BillingSummaryResponse)
def get_billing_summary(
    group_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    apply_overdue_transitions(db, group_id=group_id)

    rows = (
        db.query(BillingObligation)
        .filter(BillingObligation.group_id == group_id)
        .all()
    )

    pending = sum((r.amount for r in rows if r.status == ObligationStatus.pending), Decimal("0.00"))
    overdue = sum((r.amount for r in rows if r.status == ObligationStatus.overdue), Decimal("0.00"))
    waived = sum((r.amount for r in rows if r.status == ObligationStatus.waived), Decimal("0.00"))
    cancelled = sum((r.amount for r in rows if r.status == ObligationStatus.cancelled), Decimal("0.00"))
    collected = sum((r.amount for r in rows if r.status == ObligationStatus.paid), Decimal("0.00"))
    expected = pending + overdue + waived + collected
    completion_rate = round(float(collected / expected * 100), 1) if expected > 0 else 0.0

    return BillingSummaryResponse(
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
