from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_active_membership, get_current_user, require_group_admin
from app.core.config import settings
from app.core.database import get_db
from app.core.security import canonicalize_email, generate_opaque_token, hash_token
from app.models.audit_log import AuditLog
from app.models.group import Group, GroupMembership, GroupRole, MembershipStatus
from app.models.invitation import Invitation
from app.models.user import User
from app.schemas.group import (
    AcceptInvitationRequest,
    AcceptInvitationResponse,
    GroupAddMemberRequest,
    GroupCreateRequest,
    GroupMemberResponse,
    GroupMemberUpdateRequest,
    GroupResponse,
    GroupUpdateRequest,
    InvitationCreateRequest,
    InvitationResponse,
    InvitationSummaryResponse,
)

router = APIRouter(tags=["groups"])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


@router.get("/groups", response_model=list[GroupResponse])
@router.get("/groups/", response_model=list[GroupResponse], include_in_schema=False)
def list_my_groups(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(Group, GroupMembership.role)
        .join(GroupMembership, GroupMembership.group_id == Group.id)
        .filter(
            GroupMembership.user_id == current_user.id,
            GroupMembership.status == MembershipStatus.active,
        )
        .order_by(Group.created_at.asc())
        .all()
    )
    return [
        GroupResponse(
            id=group.id,
            name=group.name,
            currency=group.currency,
            description=group.description,
            allow_member_expenses=group.allow_member_expenses,
            created_by=group.created_by,
            my_role=role,
            created_at=group.created_at,
            updated_at=group.updated_at,
        )
        for group, role in rows
    ]


@router.post("/groups", response_model=GroupResponse, status_code=status.HTTP_201_CREATED)
@router.post(
    "/groups/",
    response_model=GroupResponse,
    status_code=status.HTTP_201_CREATED,
    include_in_schema=False,
)
def create_group(
    payload: GroupCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    group = Group(
        name=payload.name.strip(),
        currency=payload.currency.strip().upper(),
        description=payload.description.strip() if payload.description else None,
        allow_member_expenses=True,
        created_by=current_user.id,
    )
    db.add(group)
    db.flush()

    membership = GroupMembership(
        user_id=current_user.id,
        group_id=group.id,
        role=GroupRole.group_admin,
        status=MembershipStatus.active,
    )
    db.add(membership)
    db.add(
        AuditLog(
            group_id=group.id,
            actor_id=current_user.id,
            action="group.create",
            target_type="group",
            target_id=group.id,
            metadata_json={"name": group.name},
        )
    )
    db.commit()
    db.refresh(group)

    return GroupResponse(
        id=group.id,
        name=group.name,
        currency=group.currency,
        description=group.description,
        allow_member_expenses=group.allow_member_expenses,
        created_by=group.created_by,
        my_role=membership.role,
        created_at=group.created_at,
        updated_at=group.updated_at,
    )


@router.get("/groups/{group_id}", response_model=GroupResponse)
def get_group(
    group_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    group = db.get(Group, group_id)
    if not group:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found.")
    return GroupResponse(
        id=group.id,
        name=group.name,
        currency=group.currency,
        description=group.description,
        allow_member_expenses=group.allow_member_expenses,
        created_by=group.created_by,
        my_role=membership.role,
        created_at=group.created_at,
        updated_at=group.updated_at,
    )


@router.patch("/groups/{group_id}", response_model=GroupResponse)
def update_group(
    group_id: str,
    payload: GroupUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)
    group = db.get(Group, group_id)
    if not group:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found.")

    if payload.name is not None:
        cleaned = payload.name.strip()
        if len(cleaned) < 2:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Group name is too short.")
        group.name = cleaned
    if payload.currency is not None:
        group.currency = payload.currency.strip().upper()
    if "description" in payload.model_fields_set:
        group.description = payload.description.strip() if payload.description else None
    if payload.allow_member_expenses is not None:
        group.allow_member_expenses = payload.allow_member_expenses

    db.add(
        AuditLog(
            group_id=group.id,
            actor_id=current_user.id,
            action="group.update",
            target_type="group",
            target_id=group.id,
            metadata_json={"name": group.name},
        )
    )
    db.commit()
    db.refresh(group)
    return GroupResponse(
        id=group.id,
        name=group.name,
        currency=group.currency,
        description=group.description,
        allow_member_expenses=group.allow_member_expenses,
        created_by=group.created_by,
        my_role=membership.role,
        created_at=group.created_at,
        updated_at=group.updated_at,
    )


@router.post("/groups/{group_id}/leave", status_code=status.HTTP_204_NO_CONTENT)
def leave_group(
    group_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    other_members = (
        db.query(GroupMembership)
        .filter(
            GroupMembership.group_id == group_id,
            GroupMembership.user_id != current_user.id,
            GroupMembership.status == MembershipStatus.active,
        )
        .all()
    )
    if membership.role in (GroupRole.group_admin, GroupRole.super_admin) and other_members:
        has_other_admin = any(
            m.role in (GroupRole.group_admin, GroupRole.super_admin) for m in other_members
        )
        if not has_other_admin:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Promote another member to Admin before leaving this group.",
            )

    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=current_user.id,
            action="group.member.leave",
            target_type="group_membership",
            target_id=membership.id,
            metadata_json={"member_name": current_user.display_name},
        )
    )
    db.delete(membership)
    db.commit()


@router.delete("/groups/{group_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_group(
    group_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)
    group = db.get(Group, group_id)
    if not group:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found.")

    db.delete(group)
    db.commit()


@router.get("/groups/{group_id}/members", response_model=list[GroupMemberResponse])
def list_group_members(
    group_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_active_membership(group_id, current_user, db)
    rows = (
        db.query(GroupMembership, User)
        .join(User, User.id == GroupMembership.user_id)
        .filter(GroupMembership.group_id == group_id)
        .order_by(GroupMembership.created_at.asc())
        .all()
    )
    return [
        GroupMemberResponse(
            membership_id=m.id,
            user_id=u.id,
            email=u.email,
            display_name=u.display_name,
            role=m.role,
            status=m.status,
            joined_at=m.created_at,
        )
        for m, u in rows
    ]


@router.post(
    "/groups/{group_id}/members",
    response_model=GroupMemberResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_group_member(
    group_id: str,
    payload: GroupAddMemberRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    if payload.role == GroupRole.super_admin:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot assign super_admin role.",
        )

    target_email = canonicalize_email(payload.email)
    target_user = (
        db.query(User)
        .filter(User.email == target_email, User.is_active.is_(True))
        .first()
    )
    if not target_user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No registered user found with that email. Send an invitation link instead.",
        )

    existing = (
        db.query(GroupMembership)
        .filter(
            GroupMembership.group_id == group_id,
            GroupMembership.user_id == target_user.id,
        )
        .first()
    )
    if existing:
        if existing.status == MembershipStatus.active:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This user is already an active member of the group.",
            )
        existing.status = MembershipStatus.active
        existing.role = payload.role
        target_membership = existing
    else:
        target_membership = GroupMembership(
            user_id=target_user.id,
            group_id=group_id,
            role=payload.role,
            status=MembershipStatus.active,
        )
        db.add(target_membership)
        db.flush()

    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=current_user.id,
            action="group.member.add",
            target_type="group_membership",
            target_id=target_membership.id,
            metadata_json={
                "member_name": target_user.display_name,
                "role": payload.role.value,
            },
        )
    )
    db.commit()
    db.refresh(target_membership)
    return GroupMemberResponse(
        membership_id=target_membership.id,
        user_id=target_user.id,
        email=target_user.email,
        display_name=target_user.display_name,
        role=target_membership.role,
        status=target_membership.status,
        joined_at=target_membership.created_at,
    )


@router.post(
    "/groups/{group_id}/invitations",
    response_model=InvitationResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_invitation(
    group_id: str,
    payload: InvitationCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = get_active_membership(group_id, current_user, db)
    require_group_admin(membership)

    if payload.intended_role == GroupRole.super_admin:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot invite with super_admin role.",
        )

    invite_email = canonicalize_email(payload.email)
    raw_token = generate_opaque_token(32)
    invitation = Invitation(
        group_id=group_id,
        email=invite_email,
        intended_role=payload.intended_role,
        token_hash=hash_token(raw_token),
        expires_at=_utcnow() + timedelta(hours=settings.INVITATION_EXPIRE_HOURS),
        invited_by=current_user.id,
    )
    db.add(invitation)
    db.flush()

    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=current_user.id,
            action="invitation.create",
            target_type="invitation",
            target_id=invitation.id,
            metadata_json={"email": invite_email, "intended_role": payload.intended_role.value},
        )
    )
    db.commit()
    db.refresh(invitation)

    return InvitationResponse(
        id=invitation.id,
        group_id=invitation.group_id,
        email=invitation.email,
        intended_role=invitation.intended_role,
        expires_at=invitation.expires_at,
        accepted_at=invitation.accepted_at,
        invite_token=raw_token,
    )


@router.post("/invitations/accept", response_model=AcceptInvitationResponse)
def accept_invitation(
    payload: AcceptInvitationRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    token_h = hash_token(payload.token)
    invitation = db.query(Invitation).filter(Invitation.token_hash == token_h).first()
    if not invitation:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invitation not found.",
        )
    if invitation.accepted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This invitation has already been accepted.",
        )
    if _ensure_utc(invitation.expires_at) <= _utcnow():
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="This invitation has expired.",
        )
    if canonicalize_email(current_user.email) != canonicalize_email(invitation.email):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This invitation was issued for a different email address.",
        )

    existing_membership = (
        db.query(GroupMembership)
        .filter(
            GroupMembership.user_id == current_user.id,
            GroupMembership.group_id == invitation.group_id,
        )
        .first()
    )
    if existing_membership:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You are already a member of this group.",
        )

    group = db.get(Group, invitation.group_id)
    if not group:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target group no longer exists.",
        )

    # Atomically claim the one-time invitation to prevent concurrent replay
    claimed = (
        db.query(Invitation)
        .filter(Invitation.id == invitation.id, Invitation.accepted_at.is_(None))
        .update({"accepted_at": _utcnow()})
    )
    if claimed == 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This invitation has already been accepted.",
        )

    membership = GroupMembership(
        user_id=current_user.id,
        group_id=invitation.group_id,
        role=invitation.intended_role,
        status=MembershipStatus.active,
    )
    db.add(membership)
    db.add(
        AuditLog(
            group_id=invitation.group_id,
            actor_id=current_user.id,
            action="invitation.accept",
            target_type="invitation",
            target_id=invitation.id,
            metadata_json={"role": invitation.intended_role.value},
        )
    )
    db.commit()

    return AcceptInvitationResponse(
        group_id=group.id,
        group_name=group.name,
        role=membership.role,
        message=f"Joined {group.name}.",
    )


@router.patch(
    "/groups/{group_id}/members/{membership_id}",
    response_model=GroupMemberResponse,
)
def update_group_member(
    group_id: str,
    membership_id: str,
    payload: GroupMemberUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    actor_membership = get_active_membership(group_id, current_user, db)
    require_group_admin(actor_membership)

    target = (
        db.query(GroupMembership)
        .filter(
            GroupMembership.id == membership_id,
            GroupMembership.group_id == group_id,
        )
        .first()
    )
    if not target:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Group member not found."
        )

    if payload.role == GroupRole.super_admin and actor_membership.role != GroupRole.super_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only a super admin can assign the super_admin role.",
        )

    if target.user_id == current_user.id and (
        (payload.role is not None and payload.role not in (GroupRole.group_admin, GroupRole.super_admin))
        or payload.status == MembershipStatus.suspended
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot demote or suspend your own administrator membership.",
        )

    if payload.role is not None:
        target.role = payload.role
    if payload.status is not None:
        target.status = payload.status

    user = db.get(User, target.user_id)
    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=current_user.id,
            action="group.member.update",
            target_type="group_membership",
            target_id=target.id,
            metadata_json={"role": target.role.value, "status": target.status.value},
        )
    )
    db.commit()
    db.refresh(target)
    return GroupMemberResponse(
        membership_id=target.id,
        user_id=target.user_id,
        email=user.email if user else "",
        display_name=user.display_name if user else "",
        role=target.role,
        status=target.status,
        joined_at=target.created_at,
    )


@router.delete(
    "/groups/{group_id}/members/{membership_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def remove_group_member(
    group_id: str,
    membership_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    actor_membership = get_active_membership(group_id, current_user, db)
    require_group_admin(actor_membership)

    target = (
        db.query(GroupMembership)
        .filter(
            GroupMembership.id == membership_id,
            GroupMembership.group_id == group_id,
        )
        .first()
    )
    if not target:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Group member not found."
        )
    if target.user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot remove yourself from the group.",
        )

    removed_user = db.get(User, target.user_id)
    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=current_user.id,
            action="group.member.remove",
            target_type="group_membership",
            target_id=target.id,
            metadata_json={
                "removed_user_name": removed_user.display_name if removed_user else target.user_id,
            },
        )
    )
    db.delete(target)
    db.commit()


@router.get(
    "/groups/{group_id}/invitations",
    response_model=list[InvitationSummaryResponse],
)
def list_pending_invitations(
    group_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    actor_membership = get_active_membership(group_id, current_user, db)
    require_group_admin(actor_membership)

    rows = (
        db.query(Invitation)
        .filter(
            Invitation.group_id == group_id,
            Invitation.accepted_at.is_(None),
        )
        .order_by(Invitation.created_at.desc())
        .all()
    )
    return [
        InvitationSummaryResponse(
            id=inv.id,
            group_id=inv.group_id,
            email=inv.email,
            intended_role=inv.intended_role,
            expires_at=inv.expires_at,
            accepted_at=inv.accepted_at,
            created_at=inv.created_at,
        )
        for inv in rows
    ]


@router.delete(
    "/groups/{group_id}/invitations/{invitation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def revoke_invitation(
    group_id: str,
    invitation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    actor_membership = get_active_membership(group_id, current_user, db)
    require_group_admin(actor_membership)

    inv = (
        db.query(Invitation)
        .filter(
            Invitation.id == invitation_id,
            Invitation.group_id == group_id,
            Invitation.accepted_at.is_(None),
        )
        .first()
    )
    if not inv:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Pending invitation not found."
        )

    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=current_user.id,
            action="invitation.revoke",
            target_type="invitation",
            target_id=inv.id,
            metadata_json={"intended_role": inv.intended_role.value},
        )
    )
    db.delete(inv)
    db.commit()


@router.post(
    "/groups/{group_id}/invitations/{invitation_id}/resend",
    response_model=InvitationResponse,
)
def resend_invitation(
    group_id: str,
    invitation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    actor_membership = get_active_membership(group_id, current_user, db)
    require_group_admin(actor_membership)

    inv = (
        db.query(Invitation)
        .filter(
            Invitation.id == invitation_id,
            Invitation.group_id == group_id,
            Invitation.accepted_at.is_(None),
        )
        .first()
    )
    if not inv:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Pending invitation not found."
        )

    raw_token = generate_opaque_token(32)
    inv.token_hash = hash_token(raw_token)
    inv.expires_at = _utcnow() + timedelta(hours=settings.INVITATION_EXPIRE_HOURS)
    db.add(
        AuditLog(
            group_id=group_id,
            actor_id=current_user.id,
            action="invitation.resend",
            target_type="invitation",
            target_id=inv.id,
            metadata_json={"intended_role": inv.intended_role.value},
        )
    )
    db.commit()
    db.refresh(inv)
    return InvitationResponse(
        id=inv.id,
        group_id=inv.group_id,
        email=inv.email,
        intended_role=inv.intended_role,
        expires_at=inv.expires_at,
        accepted_at=inv.accepted_at,
        invite_token=raw_token,
    )
