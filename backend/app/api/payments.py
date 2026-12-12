from datetime import datetime, timezone
from urllib.parse import quote
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_active_membership, get_current_user, require_group_admin
from app.core.database import get_db
from app.models.audit_log import AuditLog
from app.models.billing import BillingObligation, ObligationStatus
from app.models.group import GroupRole
from app.models.payment import GroupUpiSettings, PaymentSubmission, PaymentSubmissionStatus
from app.models.subscription import Subscription
from app.models.user import User
from app.schemas.payment import (
    DirectPaymentRecordRequest,
    PaymentRejectRequest,
    PaymentSubmissionCreateRequest,
    PaymentSubmissionResponse,
    UpiInstructionsResponse,
    UpiSettingsResponse,
    UpiSettingsUpdateRequest,
)

router = APIRouter(prefix="/groups/{group_id}", tags=["payments"])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _serialize_submission(sub: PaymentSubmission) -> PaymentSubmissionResponse:
    return PaymentSubmissionResponse(
        id=sub.id,
        group_id=sub.group_id,
        obligation_id=sub.obligation_id,
        subscription_name_snapshot=(
            sub.obligation.subscription_name_snapshot if sub.obligation else ""
        ),
        member_user_id=sub.member_user_id,
        member_display_name=sub.member_user.display_name if sub.member_user else "",
        member_email=sub.member_user.email if sub.member_user else "",
        amount=sub.amount,
        currency=sub.currency,
        upi_reference=sub.upi_reference,
        payment_note=sub.payment_note,
        payee_name_snapshot=sub.payee_name_snapshot,
        upi_id_snapshot=sub.upi_id_snapshot,
        status=sub.status,
        rejection_reason=sub.rejection_reason,
        reviewed_by_name=sub.reviewer_user.display_name if sub.reviewer_user else None,
        reviewed_at=sub.reviewed_at,
        receipt_number=sub.receipt_number,
        submitted_at=sub.submitted_at,
        updated_at=sub.updated_at,
    )


def _get_upi_settings_or_400(group_id: str, db: Session) -> GroupUpiSettings:
    upi = db.query(GroupUpiSettings).filter(GroupUpiSettings.group_id == group_id).first()
    if not upi:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Group UPI payment details have not been configured by an admin yet.",
        )
    return upi


def _resolve_payee_for_obligation(
    ob: BillingObligation, group_id: str, db: Session
) -> tuple[str, str, str | None]:
    """Return (payee_name, upi_id, qr_code_data_url) for an obligation.

    Uses the expense payer's personal UPI details when configured; otherwise falls
    back to the group's UPI settings.
    """
    if ob.subscription_id:
        sub = (
            db.query(Subscription)
            .filter(Subscription.id == ob.subscription_id, Subscription.group_id == group_id)
            .first()
        )
        if sub and sub.paid_by_user_id:
            payer = db.query(User).filter(User.id == sub.paid_by_user_id).first()
            if payer and payer.upi_id:
                return payer.display_name, payer.upi_id, payer.upi_qr_code_data_url
    upi = _get_upi_settings_or_400(group_id, db)
    return upi.payee_name, upi.upi_id, upi.qr_code_data_url


@router.get("/upi-settings", response_model=UpiSettingsResponse | None)
def get_upi_settings(
    group_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    if membership.role == GroupRole.viewer:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Viewers cannot access payment details.",
        )
    upi = db.query(GroupUpiSettings).filter(GroupUpiSettings.group_id == group_id).first()
    if not upi:
        return None
    return UpiSettingsResponse(
        group_id=upi.group_id,
        payee_name=upi.payee_name,
        upi_id=upi.upi_id,
        qr_code_data_url=upi.qr_code_data_url,
        updated_at=upi.updated_at,
    )


@router.put("/upi-settings", response_model=UpiSettingsResponse)
def upsert_upi_settings(
    group_id: str,
    payload: UpiSettingsUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    upi = db.query(GroupUpiSettings).filter(GroupUpiSettings.group_id == group_id).first()
    if upi:
        upi.payee_name = payload.payee_name
        upi.upi_id = payload.upi_id
        upi.qr_code_data_url = payload.qr_code_data_url
        upi.updated_by = current_user.id
    else:
        upi = GroupUpiSettings(
            group_id=group_id,
            payee_name=payload.payee_name,
            upi_id=payload.upi_id,
            qr_code_data_url=payload.qr_code_data_url,
            updated_by=current_user.id,
        )
        db.add(upi)

    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=current_user.id,
            action="group.upi_settings.update",
            target_type="group_upi_settings",
            target_id=group_id,
            metadata_json={
                "upi_id": payload.upi_id,
                "payee_name": payload.payee_name,
                "has_custom_qr": bool(payload.qr_code_data_url),
            },
        )
    )
    db.commit()
    db.refresh(upi)
    return UpiSettingsResponse(
        group_id=upi.group_id,
        payee_name=upi.payee_name,
        upi_id=upi.upi_id,
        qr_code_data_url=upi.qr_code_data_url,
        updated_at=upi.updated_at,
    )


@router.get(
    "/billing-obligations/{obligation_id}/upi-instructions",
    response_model=UpiInstructionsResponse,
)
def get_upi_instructions(
    group_id: str,
    obligation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    if membership.role == GroupRole.viewer:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Viewers cannot access payment instructions.",
        )

    ob = (
        db.query(BillingObligation)
        .filter(BillingObligation.id == obligation_id, BillingObligation.group_id == group_id)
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
            detail="You can only view payment instructions for your own obligations.",
        )

    if ob.status not in (ObligationStatus.pending, ObligationStatus.overdue):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot pay an obligation with status '{ob.status.value}'.",
        )

    payee_name, upi_id, qr_code_data_url = _resolve_payee_for_obligation(ob, group_id, db)
    ref_code = f"SUB-{ob.id[:8].upper()}"
    note = f"{ob.subscription_name_snapshot} ({ref_code})"
    deep_link = (
        f"upi://pay?pa={quote(upi_id, safe='@')}"
        f"&pn={quote(payee_name)}"
        f"&am={ob.amount:.2f}"
        f"&cu={quote(ob.currency)}"
        f"&tn={quote(note)}"
    )

    return UpiInstructionsResponse(
        obligation_id=ob.id,
        group_id=ob.group_id,
        subscription_name=ob.subscription_name_snapshot,
        payee_name=payee_name,
        upi_id=upi_id,
        qr_code_data_url=qr_code_data_url,
        amount=ob.amount,
        currency=ob.currency,
        obligation_reference=ref_code,
        upi_deep_link=deep_link,
    )


@router.post(
    "/billing-obligations/{obligation_id}/submissions",
    response_model=PaymentSubmissionResponse,
    status_code=status.HTTP_201_CREATED,
)
def submit_manual_upi_payment(
    group_id: str,
    obligation_id: str,
    payload: PaymentSubmissionCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    if membership.role == GroupRole.viewer:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Viewers cannot submit payments.",
        )

    ob = (
        db.query(BillingObligation)
        .filter(BillingObligation.id == obligation_id, BillingObligation.group_id == group_id)
        .first()
    )
    if not ob:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Billing obligation not found in this group.",
        )

    if ob.member_user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only submit payment references for your own obligations.",
        )

    if ob.status not in (ObligationStatus.pending, ObligationStatus.overdue):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot submit payment for an obligation with status '{ob.status.value}'.",
        )

    payee_name, upi_id, _ = _resolve_payee_for_obligation(ob, group_id, db)

    existing_active = (
        db.query(PaymentSubmission)
        .filter(
            PaymentSubmission.obligation_id == ob.id,
            PaymentSubmission.status == PaymentSubmissionStatus.pending_verification,
        )
        .first()
    )
    if existing_active:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A payment submission is already pending verification for this obligation.",
        )

    submission = PaymentSubmission(
        group_id=group_id,
        obligation_id=ob.id,
        member_user_id=current_user.id,
        amount=ob.amount,
        currency=ob.currency,
        upi_reference=payload.upi_reference,
        payment_note=payload.payment_note,
        payee_name_snapshot=payee_name,
        upi_id_snapshot=upi_id,
        status=PaymentSubmissionStatus.pending_verification,
    )
    try:
        db.add(submission)
        db.flush()
        db.add(
            AuditLog(
                group_id=group_id,
                actor_id=current_user.id,
                action="payment.submission.create",
                target_type="payment_submission",
                target_id=submission.id,
                metadata_json={
                    "obligation_id": ob.id,
                    "amount": str(ob.amount),
                    "has_upi_reference": bool(payload.upi_reference),
                },
            )
        )
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A payment submission is already pending verification for this obligation.",
        )

    loaded = (
        db.query(PaymentSubmission)
        .options(
            joinedload(PaymentSubmission.obligation),
            joinedload(PaymentSubmission.member_user),
            joinedload(PaymentSubmission.reviewer_user),
        )
        .filter(PaymentSubmission.id == submission.id)
        .one()
    )
    return _serialize_submission(loaded)


@router.get("/payment-submissions", response_model=list[PaymentSubmissionResponse])
def list_group_payment_submissions(
    group_id: str,
    status_filter: PaymentSubmissionStatus | None = Query(default=None, alias="status"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    query = (
        db.query(PaymentSubmission)
        .options(
            joinedload(PaymentSubmission.obligation),
            joinedload(PaymentSubmission.member_user),
            joinedload(PaymentSubmission.reviewer_user),
        )
        .filter(PaymentSubmission.group_id == group_id)
    )
    if status_filter is not None:
        query = query.filter(PaymentSubmission.status == status_filter)

    rows = query.order_by(PaymentSubmission.submitted_at.desc()).all()
    return [_serialize_submission(r) for r in rows]


@router.get("/my-payment-submissions", response_model=list[PaymentSubmissionResponse])
def list_my_payment_submissions(
    group_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    if membership.role == GroupRole.viewer:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Viewers cannot access payment submissions.",
        )

    rows = (
        db.query(PaymentSubmission)
        .options(
            joinedload(PaymentSubmission.obligation),
            joinedload(PaymentSubmission.member_user),
            joinedload(PaymentSubmission.reviewer_user),
        )
        .filter(
            PaymentSubmission.group_id == group_id,
            PaymentSubmission.member_user_id == current_user.id,
        )
        .order_by(PaymentSubmission.submitted_at.desc())
        .all()
    )
    return [_serialize_submission(r) for r in rows]


@router.post(
    "/payment-submissions/{submission_id}/approve",
    response_model=PaymentSubmissionResponse,
)
def approve_payment_submission(
    group_id: str,
    submission_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    sub = (
        db.query(PaymentSubmission)
        .options(
            joinedload(PaymentSubmission.obligation),
            joinedload(PaymentSubmission.member_user),
            joinedload(PaymentSubmission.reviewer_user),
        )
        .filter(
            PaymentSubmission.id == submission_id,
            PaymentSubmission.group_id == group_id,
        )
        .first()
    )
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Payment submission not found in this group.",
        )

    if sub.status != PaymentSubmissionStatus.pending_verification:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot approve submission with status '{sub.status.value}'.",
        )

    ob = sub.obligation
    if not ob or ob.status not in (ObligationStatus.pending, ObligationStatus.overdue):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Associated billing obligation is no longer open for settlement.",
        )

    now = _utcnow()
    receipt = f"SUB-{now.strftime('%Y%m%d')}-{sub.id[:6].upper()}"

    sub.status = PaymentSubmissionStatus.approved
    sub.reviewed_by = current_user.id
    sub.reviewed_at = now
    sub.receipt_number = receipt

    ob.status = ObligationStatus.paid
    ob.settled_at = now

    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=current_user.id,
            action="payment.submission.approve",
            target_type="payment_submission",
            target_id=sub.id,
            metadata_json={
                "obligation_id": ob.id,
                "receipt_number": receipt,
                "amount": str(sub.amount),
            },
        )
    )
    db.commit()

    refreshed = (
        db.query(PaymentSubmission)
        .options(
            joinedload(PaymentSubmission.obligation),
            joinedload(PaymentSubmission.member_user),
            joinedload(PaymentSubmission.reviewer_user),
        )
        .filter(PaymentSubmission.id == sub.id)
        .one()
    )
    return _serialize_submission(refreshed)


@router.post(
    "/payment-submissions/{submission_id}/reject",
    response_model=PaymentSubmissionResponse,
)
def reject_payment_submission(
    group_id: str,
    submission_id: str,
    payload: PaymentRejectRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    sub = (
        db.query(PaymentSubmission)
        .options(
            joinedload(PaymentSubmission.obligation),
            joinedload(PaymentSubmission.member_user),
            joinedload(PaymentSubmission.reviewer_user),
        )
        .filter(
            PaymentSubmission.id == submission_id,
            PaymentSubmission.group_id == group_id,
        )
        .first()
    )
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Payment submission not found in this group.",
        )

    if sub.status != PaymentSubmissionStatus.pending_verification:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot reject submission with status '{sub.status.value}'.",
        )

    now = _utcnow()
    sub.status = PaymentSubmissionStatus.rejected
    sub.rejection_reason = payload.reason
    sub.reviewed_by = current_user.id
    sub.reviewed_at = now

    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=current_user.id,
            action="payment.submission.reject",
            target_type="payment_submission",
            target_id=sub.id,
            metadata_json={"obligation_id": sub.obligation_id, "reason": payload.reason},
        )
    )
    db.commit()

    refreshed = (
        db.query(PaymentSubmission)
        .options(
            joinedload(PaymentSubmission.obligation),
            joinedload(PaymentSubmission.member_user),
            joinedload(PaymentSubmission.reviewer_user),
        )
        .filter(PaymentSubmission.id == sub.id)
        .one()
    )
    return _serialize_submission(refreshed)


@router.post(
    "/payments/record-direct",
    response_model=PaymentSubmissionResponse,
    status_code=status.HTTP_201_CREATED,
)
def record_direct_payment(
    group_id: str,
    payload: DirectPaymentRecordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    ob = (
        db.query(BillingObligation)
        .filter(
            BillingObligation.id == payload.obligation_id,
            BillingObligation.group_id == group_id,
        )
        .first()
    )
    if not ob:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Billing obligation not found."
        )
    if ob.status in (ObligationStatus.paid, ObligationStatus.waived, ObligationStatus.cancelled):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Obligation is already {ob.status.value}.",
        )

    now = _utcnow()
    receipt = f"SUB-{now.strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    submission = PaymentSubmission(
        group_id=group_id,
        obligation_id=ob.id,
        member_user_id=ob.member_user_id,
        amount=ob.amount,
        currency=ob.currency,
        upi_reference=f"{payload.payment_method.upper()}" + (f" · {payload.reference_note}" if payload.reference_note else ""),
        payment_note=payload.reference_note,
        payee_name_snapshot=current_user.display_name,
        upi_id_snapshot=payload.payment_method.lower(),
        status=PaymentSubmissionStatus.approved,
        reviewed_by=current_user.id,
        reviewed_at=now,
        receipt_number=receipt,
    )
    ob.status = ObligationStatus.paid
    ob.settled_at = now
    ob.updated_at = now

    db.add(submission)
    db.flush()
    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=current_user.id,
            action="payment.direct.record",
            target_type="payment_submission",
            target_id=submission.id,
            metadata_json={
                "obligation_id": ob.id,
                "amount": str(ob.amount),
                "payment_method": payload.payment_method,
            },
        )
    )
    db.commit()

    loaded = (
        db.query(PaymentSubmission)
        .options(
            joinedload(PaymentSubmission.obligation),
            joinedload(PaymentSubmission.member_user),
            joinedload(PaymentSubmission.reviewer_user),
        )
        .filter(PaymentSubmission.id == submission.id)
        .one()
    )
    return _serialize_submission(loaded)
