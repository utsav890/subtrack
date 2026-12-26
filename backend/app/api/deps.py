from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import decode_access_token
from app.models.group import GroupMembership, GroupRole, MembershipStatus
from app.models.user import User

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        payload = decode_access_token(credentials.credentials)
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = db.get(User, payload["sub"])
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def get_active_membership(
    group_id: str,
    user: User,
    db: Session,
) -> GroupMembership:
    membership = (
        db.query(GroupMembership)
        .filter(
            GroupMembership.group_id == group_id,
            GroupMembership.user_id == user.id,
            GroupMembership.status == MembershipStatus.active,
        )
        .first()
    )
    if not membership:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have access to this group.",
        )
    return membership


def require_group_admin(
    membership: GroupMembership,
) -> GroupMembership:
    if membership.role not in (GroupRole.super_admin, GroupRole.group_admin):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Group administrator privileges are required for this action.",
        )
    return membership


def require_super_admin(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    from app.models.group import GroupMembership, GroupRole, MembershipStatus

    is_super_admin = (
        db.query(GroupMembership)
        .filter(
            GroupMembership.user_id == current_user.id,
            GroupMembership.role == GroupRole.super_admin,
            GroupMembership.status == MembershipStatus.active,
        )
        .first()
    )
    if not is_super_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Super administrator privileges are required for this action.",
        )
    return current_user
