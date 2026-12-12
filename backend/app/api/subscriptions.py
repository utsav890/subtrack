from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_active_membership, get_current_user, require_group_admin
from app.core.database import get_db
from app.models.audit_log import AuditLog
from app.models.billing import BillingCycle, BillingObligation, ObligationStatus
from app.models.group import Group, GroupMembership, GroupRole, MembershipStatus
from app.models.subscription import (
    BillingFrequency,
    ExpenseType,
    Subscription,
    SubscriptionAssignment,
    SubscriptionStatus,
)
from app.models.user import User
from app.schemas.subscription import (
    AssignmentCreateRequest,
    AssignmentUpdateRequest,
    SubscriptionAssignmentResponse,
    SubscriptionCreateRequest,
    SubscriptionResponse,
    SubscriptionUpdateRequest,
)

router = APIRouter(prefix="/groups/{group_id}", tags=["subscriptions"])


def _serialize_assignment(a: SubscriptionAssignment) -> SubscriptionAssignmentResponse:
    return SubscriptionAssignmentResponse(
        id=a.id,
        subscription_id=a.subscription_id,
        member_user_id=a.member_user_id,
        member_display_name=a.member_user.display_name if a.member_user else "",
        member_email=a.member_user.email if a.member_user else "",
        contribution_amount=a.contribution_amount,
        assigned_at=a.assigned_at,
        updated_at=a.updated_at,
    )


def _serialize_subscription(
    sub: Subscription, *, only_member_user_id: str | None = None, paid_by_name: str | None = None
) -> SubscriptionResponse:
    assignments = sub.assignments
    if only_member_user_id is not None:
        assignments = [a for a in assignments if a.member_user_id == only_member_user_id]
    return SubscriptionResponse(
        id=sub.id,
        group_id=sub.group_id,
        name=sub.name,
        provider=sub.provider,
        description=sub.description,
        price_amount=sub.price_amount,
        currency=sub.currency,
        expense_type=sub.expense_type,
        category=sub.category,
        paid_by_user_id=sub.paid_by_user_id,
        paid_by_name=paid_by_name,
        billing_frequency=sub.billing_frequency,
        custom_interval_days=sub.custom_interval_days,
        billing_day=sub.billing_day,
        next_renewal_date=sub.next_renewal_date,
        status=sub.status,
        created_by=sub.created_by,
        created_at=sub.created_at,
        updated_at=sub.updated_at,
        assignments=[_serialize_assignment(a) for a in assignments],
    )


def _get_group_subscription(group_id: str, subscription_id: str, db: Session) -> Subscription:
    sub = (
        db.query(Subscription)
        .options(joinedload(Subscription.assignments).joinedload(SubscriptionAssignment.member_user))
        .filter(Subscription.id == subscription_id, Subscription.group_id == group_id)
        .first()
    )
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subscription not found in this group.",
        )
    return sub


def _verify_active_group_member(group_id: str, member_user_id: str, db: Session) -> None:
    membership = (
        db.query(GroupMembership)
        .filter(
            GroupMembership.group_id == group_id,
            GroupMembership.user_id == member_user_id,
            GroupMembership.status == MembershipStatus.active,
        )
        .first()
    )
    if not membership:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Assigned user must be an active member of this group.",
        )


@router.get("/subscriptions", response_model=list[SubscriptionResponse])
def list_subscriptions(
    group_id: str,
    include_archived: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    query = (
        db.query(Subscription)
        .options(joinedload(Subscription.assignments).joinedload(SubscriptionAssignment.member_user))
        .filter(Subscription.group_id == group_id)
    )
    if not include_archived:
        query = query.filter(Subscription.status != SubscriptionStatus.archived)

    subs = query.order_by(Subscription.created_at.asc()).all()

    if membership.role == GroupRole.member:
        return [
            _serialize_subscription(s, only_member_user_id=current_user.id)
            for s in subs
            if any(a.member_user_id == current_user.id for a in s.assignments)
        ]

    return [_serialize_subscription(s) for s in subs]


@router.get("/my-subscriptions", response_model=list[SubscriptionResponse])
def list_my_subscriptions(
    group_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_active_membership(group_id, current_user, db)
    subs = (
        db.query(Subscription)
        .options(joinedload(Subscription.assignments).joinedload(SubscriptionAssignment.member_user))
        .join(SubscriptionAssignment, SubscriptionAssignment.subscription_id == Subscription.id)
        .filter(
            Subscription.group_id == group_id,
            Subscription.status != SubscriptionStatus.archived,
            SubscriptionAssignment.member_user_id == current_user.id,
        )
        .order_by(Subscription.created_at.asc())
        .all()
    )
    return [_serialize_subscription(s, only_member_user_id=current_user.id) for s in subs]


@router.post("/subscriptions", response_model=SubscriptionResponse, status_code=status.HTTP_201_CREATED)
def create_subscription(
    group_id: str,
    payload: SubscriptionCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    group = db.get(Group, group_id)
    if payload.expense_type == ExpenseType.one_time:
        if membership.role == GroupRole.viewer:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Viewers cannot log shared expenses.",
            )
        if membership.role == GroupRole.member and (not group or not group.allow_member_expenses):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Group administrators have disabled member expense logging.",
            )
    else:
        require_group_admin(membership)

    paid_by_id = payload.paid_by_user_id or current_user.id
    _verify_active_group_member(group_id, paid_by_id, db)

    for a in payload.assignments:
        _verify_active_group_member(group_id, a.member_user_id, db)

    sub = Subscription(
        group_id=group_id,
        name=payload.name,
        provider=payload.provider,
        description=payload.description.strip() if payload.description else None,
        price_amount=payload.price_amount,
        currency=payload.currency,
        expense_type=payload.expense_type,
        category=payload.category,
        paid_by_user_id=paid_by_id,
        billing_frequency=payload.billing_frequency,
        custom_interval_days=payload.custom_interval_days,
        billing_day=payload.billing_day,
        next_renewal_date=payload.next_renewal_date,
        status=SubscriptionStatus.active,
        created_by=current_user.id,
    )
    db.add(sub)
    db.flush()

    for a in payload.assignments:
        db.add(
            SubscriptionAssignment(
                subscription_id=sub.id,
                member_user_id=a.member_user_id,
                contribution_amount=a.contribution_amount,
            )
        )

    # For one-time expenses, generate the single set of obligations immediately
    if sub.expense_type == ExpenseType.one_time and payload.assignments:
        now = datetime.now(timezone.utc)
        cycle = BillingCycle(
            group_id=group_id,
            subscription_id=sub.id,
            period_start=sub.next_renewal_date,
            period_end=sub.next_renewal_date,
            generation_key=f"one_time:{sub.id}",
            generated_by=current_user.id,
        )
        db.add(cycle)
        db.flush()
        for a in payload.assignments:
            is_payer = a.member_user_id == paid_by_id
            db.add(
                BillingObligation(
                    group_id=group_id,
                    subscription_id=sub.id,
                    billing_cycle_id=cycle.id,
                    member_user_id=a.member_user_id,
                    billing_period_start=sub.next_renewal_date,
                    billing_period_end=sub.next_renewal_date,
                    amount=a.contribution_amount,
                    currency=sub.currency,
                    subscription_name_snapshot=sub.name,
                    provider_snapshot=sub.provider,
                    due_date=sub.next_renewal_date,
                    status=ObligationStatus.paid if is_payer else ObligationStatus.pending,
                    settled_at=now if is_payer else None,
                    status_reason="Paid upfront by payer" if is_payer else None,
                )
            )

    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=current_user.id,
            action="subscription.create",
            target_type="subscription",
            target_id=sub.id,
            metadata_json={
                "name": sub.name,
                "expense_type": sub.expense_type.value,
                "category": sub.category.value,
                "currency": sub.currency,
                "price_amount": str(sub.price_amount),
                "assignment_count": len(payload.assignments),
            },
        )
    )
    db.commit()
    payer = db.get(User, paid_by_id)
    return _serialize_subscription(
        _get_group_subscription(group_id, sub.id, db),
        paid_by_name=payer.display_name if payer else None,
    )


@router.get("/subscriptions/{subscription_id}", response_model=SubscriptionResponse)
def get_subscription(
    group_id: str,
    subscription_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    sub = _get_group_subscription(group_id, subscription_id, db)

    if membership.role == GroupRole.member:
        is_assigned = any(a.member_user_id == current_user.id for a in sub.assignments)
        if not is_assigned:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not assigned to this subscription.",
            )
        return _serialize_subscription(sub, only_member_user_id=current_user.id)

    return _serialize_subscription(sub)


@router.patch("/subscriptions/{subscription_id}", response_model=SubscriptionResponse)
def update_subscription(
    group_id: str,
    subscription_id: str,
    payload: SubscriptionUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    sub = _get_group_subscription(group_id, subscription_id, db)
    if sub.status == SubscriptionStatus.archived:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Archived subscriptions must be restored before editing.",
        )

    if payload.status == SubscriptionStatus.archived:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Use the archive endpoint to archive a subscription.",
        )

    updates = payload.model_dump(exclude_unset=True)
    next_freq = updates.get("billing_frequency", sub.billing_frequency)
    next_interval = updates.get("custom_interval_days", sub.custom_interval_days)
    if next_freq == BillingFrequency.custom and next_interval is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="custom_interval_days is required for custom billing frequency.",
        )
    if next_freq != BillingFrequency.custom:
        updates["custom_interval_days"] = None

    for field, value in updates.items():
        if field == "description" and value is not None:
            value = value.strip() or None
        setattr(sub, field, value)

    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=current_user.id,
            action="subscription.update",
            target_type="subscription",
            target_id=sub.id,
            metadata_json={"updated_fields": sorted(updates.keys())},
        )
    )
    db.commit()
    return _serialize_subscription(_get_group_subscription(group_id, sub.id, db))


@router.post("/subscriptions/{subscription_id}/archive", response_model=SubscriptionResponse)
def archive_subscription(
    group_id: str,
    subscription_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    sub = _get_group_subscription(group_id, subscription_id, db)
    if sub.status == SubscriptionStatus.archived:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Subscription is already archived.",
        )

    sub.status = SubscriptionStatus.archived
    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=current_user.id,
            action="subscription.archive",
            target_type="subscription",
            target_id=sub.id,
            metadata_json={"name": sub.name},
        )
    )
    db.commit()
    return _serialize_subscription(_get_group_subscription(group_id, sub.id, db))


@router.post("/subscriptions/{subscription_id}/restore", response_model=SubscriptionResponse)
def restore_subscription(
    group_id: str,
    subscription_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    sub = _get_group_subscription(group_id, subscription_id, db)
    if sub.status != SubscriptionStatus.archived:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only archived subscriptions can be restored.",
        )

    sub.status = SubscriptionStatus.active
    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=current_user.id,
            action="subscription.restore",
            target_type="subscription",
            target_id=sub.id,
            metadata_json={"name": sub.name},
        )
    )
    db.commit()
    return _serialize_subscription(_get_group_subscription(group_id, sub.id, db))


@router.delete(
    "/subscriptions/{subscription_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_subscription(
    group_id: str,
    subscription_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    sub = _get_group_subscription(group_id, subscription_id, db)

    has_cycles = (
        db.query(BillingCycle.id)
        .filter(BillingCycle.subscription_id == sub.id)
        .first()
        is not None
    )
    has_obligations = (
        db.query(BillingObligation.id)
        .filter(BillingObligation.subscription_id == sub.id)
        .first()
        is not None
    )
    if has_cycles or has_obligations:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This subscription has existing billing or payment history. Archive it instead to preserve your financial ledger.",
        )

    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=current_user.id,
            action="subscription.delete",
            target_type="subscription",
            target_id=sub.id,
            metadata_json={"name": sub.name},
        )
    )
    db.delete(sub)
    db.commit()


@router.post(
    "/subscriptions/{subscription_id}/assignments",
    response_model=SubscriptionAssignmentResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_assignment(
    group_id: str,
    subscription_id: str,
    payload: AssignmentCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    sub = _get_group_subscription(group_id, subscription_id, db)
    if sub.status == SubscriptionStatus.archived:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot modify assignments on an archived subscription.",
        )

    _verify_active_group_member(group_id, payload.member_user_id, db)

    existing = (
        db.query(SubscriptionAssignment)
        .filter(
            SubscriptionAssignment.subscription_id == sub.id,
            SubscriptionAssignment.member_user_id == payload.member_user_id,
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This member is already assigned to the subscription.",
        )

    assignment = SubscriptionAssignment(
        subscription_id=sub.id,
        member_user_id=payload.member_user_id,
        contribution_amount=payload.contribution_amount,
    )
    db.add(assignment)
    db.flush()

    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=current_user.id,
            action="subscription.assignment.create",
            target_type="subscription_assignment",
            target_id=assignment.id,
            metadata_json={
                "subscription_id": sub.id,
                "member_user_id": payload.member_user_id,
                "contribution_amount": str(payload.contribution_amount),
            },
        )
    )
    db.commit()

    refreshed = (
        db.query(SubscriptionAssignment)
        .options(joinedload(SubscriptionAssignment.member_user))
        .filter(SubscriptionAssignment.id == assignment.id)
        .one()
    )
    return _serialize_assignment(refreshed)


@router.patch(
    "/subscriptions/{subscription_id}/assignments/{assignment_id}",
    response_model=SubscriptionAssignmentResponse,
)
def update_assignment(
    group_id: str,
    subscription_id: str,
    assignment_id: str,
    payload: AssignmentUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    sub = _get_group_subscription(group_id, subscription_id, db)
    if sub.status == SubscriptionStatus.archived:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot modify assignments on an archived subscription.",
        )

    assignment = (
        db.query(SubscriptionAssignment)
        .options(joinedload(SubscriptionAssignment.member_user))
        .filter(
            SubscriptionAssignment.id == assignment_id,
            SubscriptionAssignment.subscription_id == sub.id,
        )
        .first()
    )
    if not assignment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assignment not found for this subscription.",
        )

    assignment.contribution_amount = payload.contribution_amount
    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=current_user.id,
            action="subscription.assignment.update",
            target_type="subscription_assignment",
            target_id=assignment.id,
            metadata_json={
                "subscription_id": sub.id,
                "contribution_amount": str(payload.contribution_amount),
            },
        )
    )
    db.commit()
    db.refresh(assignment)
    return _serialize_assignment(assignment)


@router.delete(
    "/subscriptions/{subscription_id}/assignments/{assignment_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_assignment(
    group_id: str,
    subscription_id: str,
    assignment_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    sub = _get_group_subscription(group_id, subscription_id, db)
    if sub.status == SubscriptionStatus.archived:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot modify assignments on an archived subscription.",
        )

    assignment = (
        db.query(SubscriptionAssignment)
        .filter(
            SubscriptionAssignment.id == assignment_id,
            SubscriptionAssignment.subscription_id == sub.id,
        )
        .first()
    )
    if not assignment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assignment not found for this subscription.",
        )

    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=current_user.id,
            action="subscription.assignment.delete",
            target_type="subscription_assignment",
            target_id=assignment.id,
            metadata_json={"subscription_id": sub.id, "member_user_id": assignment.member_user_id},
        )
    )
    db.delete(assignment)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
