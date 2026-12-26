from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.database import get_db
from app.core.rate_limit import rate_limit_auth
from app.core.security import (
    canonicalize_email,
    create_access_token,
    generate_opaque_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.models.audit_log import AuditLog
from app.models.group import Group, GroupMembership, GroupRole, MembershipStatus
from app.models.session import RefreshSession
from app.models.token import ActionToken, TokenPurpose
from app.models.user import User
from app.schemas.auth import (
    AuthTokenResponse,
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    MessageResponse,
    RegisterRequest,
    ResetPasswordRequest,
    UpdateProfileRequest,
    UserResponse,
    VerifyEmailRequest,
)
from app.schemas.group import GroupResponse

router = APIRouter(prefix="/auth", tags=["auth"])

REFRESH_COOKIE_NAME = "subtrack_refresh_token"
# Precomputed valid bcrypt hash used for constant-time dummy check on unknown emails
_DUMMY_BCRYPT_HASH = "$2b$12$C6UzMDM.H6dfI/f/IKxGhu6y6v9L7sQ9F3K2nX8d9G7xJ2L5K9v2O"


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _set_refresh_cookie(response: Response, raw_refresh: str) -> None:
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=raw_refresh,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        httponly=True,
        secure=settings.ENVIRONMENT == "production",
        samesite="lax",
        path="/auth",
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        key=REFRESH_COOKIE_NAME,
        httponly=True,
        secure=settings.ENVIRONMENT == "production",
        samesite="lax",
        path="/auth",
    )


def _extract_refresh_cookie(request: Request) -> str | None:
    cookie_token = request.cookies.get(REFRESH_COOKIE_NAME)
    if cookie_token:
        # Defense-in-depth CSRF check for cookie-authenticated state-changing requests
        if request.headers.get("x-requested-with") != "XMLHttpRequest":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Missing CSRF header.",
            )
    return cookie_token


def _issue_session_tokens(
    user: User, request: Request, response: Response, db: Session
) -> AuthTokenResponse:
    raw_refresh = generate_opaque_token(32)
    session = RefreshSession(
        user_id=user.id,
        token_hash=hash_token(raw_refresh),
        expires_at=_utcnow() + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
        user_agent=(request.headers.get("user-agent") or "")[:255] or None,
        ip_address=request.client.host if request.client else None,
    )
    db.add(session)
    db.commit()

    _set_refresh_cookie(response, raw_refresh)
    access_token = create_access_token(user.id, user.email)

    # Fetch user's active groups with membership roles
    rows = (
        db.query(Group, GroupMembership.role)
        .join(GroupMembership, GroupMembership.group_id == Group.id)
        .filter(
            GroupMembership.user_id == user.id,
            GroupMembership.status == MembershipStatus.active,
        )
        .order_by(Group.created_at.asc())
        .all()
    )
    groups = [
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

    # Compute user role from memberships
    user_role = "member"
    for _, role in rows:
        if role == GroupRole.super_admin:
            user_role = "super_admin"
            break
        if role == GroupRole.group_admin:
            user_role = "admin"

    user_data = UserResponse.model_validate(user)
    user_data.role = user_role

    return AuthTokenResponse(
        access_token=access_token,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=user_data,
        groups=groups,
    )


@router.post(
    "/register",
    response_model=AuthTokenResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_auth)],
)
def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    email = canonicalize_email(payload.email)
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        email=email,
        password_hash=hash_password(payload.password),
        display_name=payload.display_name,
    )
    db.add(user)
    db.flush()

    raw_verify_token = generate_opaque_token(32)
    db.add(
        ActionToken(
            user_id=user.id,
            purpose=TokenPurpose.email_verification,
            token_hash=hash_token(raw_verify_token),
            expires_at=_utcnow() + timedelta(hours=24),
        )
    )
    db.add(
        AuditLog(
            actor_id=user.id,
            action="auth.register",
            target_type="user",
            target_id=user.id,
            metadata_json={"email": email},
        )
    )
    return _issue_session_tokens(user, request, response, db)


@router.post(
    "/login",
    response_model=AuthTokenResponse,
    dependencies=[Depends(rate_limit_auth)],
)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    email = canonicalize_email(payload.email)
    user = db.query(User).filter(User.email == email).first()
    if not user:
        # Constant-time dummy verification to prevent timing-based user enumeration
        try:
            verify_password(payload.password, _DUMMY_BCRYPT_HASH)
        except Exception:
            pass
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if not verify_password(payload.password, user.password_hash) or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    db.add(
        AuditLog(
            actor_id=user.id,
            action="auth.login",
            target_type="user",
            target_id=user.id,
            metadata_json={},
        )
    )
    return _issue_session_tokens(user, request, response, db)


@router.post(
    "/refresh",
    response_model=AuthTokenResponse,
    dependencies=[Depends(rate_limit_auth)],
)
def refresh_tokens(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    raw_token = _extract_refresh_cookie(request)
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token.",
        )

    token_h = hash_token(raw_token)
    session = db.query(RefreshSession).filter(RefreshSession.token_hash == token_h).first()
    if (
        not session
        or session.revoked_at is not None
        or _ensure_utc(session.expires_at) <= _utcnow()
    ):
        _clear_refresh_cookie(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token.",
        )

    user = db.get(User, session.user_id)
    if not user or not user.is_active:
        _clear_refresh_cookie(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token.",
        )

    # Rotate refresh session
    session.revoked_at = _utcnow()
    return _issue_session_tokens(user, request, response, db)


@router.post("/logout", response_model=MessageResponse)
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    raw_token = _extract_refresh_cookie(request)
    if raw_token:
        token_h = hash_token(raw_token)
        session = db.query(RefreshSession).filter(RefreshSession.token_hash == token_h).first()
        if session and session.revoked_at is None:
            session.revoked_at = _utcnow()
            db.add(
                AuditLog(
                    actor_id=session.user_id,
                    action="auth.logout",
                    target_type="session",
                    target_id=session.id,
                    metadata_json={},
                )
            )
            db.commit()
    _clear_refresh_cookie(response)
    return MessageResponse(message="Signed out.")


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return UserResponse.model_validate(current_user)


@router.post(
    "/forgot-password",
    response_model=MessageResponse,
    dependencies=[Depends(rate_limit_auth)],
)
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    email = canonicalize_email(payload.email)
    user = db.query(User).filter(User.email == email).first()
    generic_msg = "If an account exists for that email, password reset instructions have been prepared."

    if user and user.is_active:
        raw_token = generate_opaque_token(32)
        db.add(
            ActionToken(
                user_id=user.id,
                purpose=TokenPurpose.password_reset,
                token_hash=hash_token(raw_token),
                expires_at=_utcnow() + timedelta(minutes=settings.PASSWORD_RESET_EXPIRE_MINUTES),
            )
        )
        db.add(
            AuditLog(
                actor_id=user.id,
                action="auth.forgot_password",
                target_type="user",
                target_id=user.id,
                metadata_json={},
            )
        )
        db.commit()

    return MessageResponse(message=generic_msg)


@router.post(
    "/reset-password",
    response_model=MessageResponse,
    dependencies=[Depends(rate_limit_auth)],
)
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    token_h = hash_token(payload.token)
    action_token = (
        db.query(ActionToken)
        .filter(
            ActionToken.token_hash == token_h,
            ActionToken.purpose == TokenPurpose.password_reset,
        )
        .first()
    )
    if (
        not action_token
        or action_token.used_at is not None
        or _ensure_utc(action_token.expires_at) <= _utcnow()
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset token.",
        )

    user = db.get(User, action_token.user_id)
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset token.",
        )

    now = _utcnow()
    updated = (
        db.query(ActionToken)
        .filter(ActionToken.id == action_token.id, ActionToken.used_at.is_(None))
        .update({"used_at": now})
    )
    if updated == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset token.",
        )

    user.password_hash = hash_password(payload.new_password)
    db.query(RefreshSession).filter(
        RefreshSession.user_id == user.id,
        RefreshSession.revoked_at.is_(None),
    ).update({"revoked_at": now})

    db.add(
        AuditLog(
            actor_id=user.id,
            action="auth.reset_password",
            target_type="user",
            target_id=user.id,
            metadata_json={},
        )
    )
    db.commit()
    return MessageResponse(message="Password updated. Please sign in with your new password.")


@router.post(
    "/verify-email",
    response_model=MessageResponse,
    dependencies=[Depends(rate_limit_auth)],
)
def verify_email(payload: VerifyEmailRequest, db: Session = Depends(get_db)):
    token_h = hash_token(payload.token)
    action_token = (
        db.query(ActionToken)
        .filter(
            ActionToken.token_hash == token_h,
            ActionToken.purpose == TokenPurpose.email_verification,
        )
        .first()
    )
    if (
        not action_token
        or action_token.used_at is not None
        or _ensure_utc(action_token.expires_at) <= _utcnow()
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification token.",
        )

    user = db.get(User, action_token.user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification token.",
        )

    now = _utcnow()
    updated = (
        db.query(ActionToken)
        .filter(ActionToken.id == action_token.id, ActionToken.used_at.is_(None))
        .update({"used_at": now})
    )
    if updated == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification token.",
        )

    user.verified_at = now
    db.add(
        AuditLog(
            actor_id=user.id,
            action="auth.verify_email",
            target_type="user",
            target_id=user.id,
            metadata_json={},
        )
    )
    db.commit()
    return MessageResponse(message="Email verified.")


@router.patch("/me", response_model=UserResponse)
def update_my_profile(
    payload: UpdateProfileRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.display_name is not None:
        current_user.display_name = payload.display_name
    if "phone" in payload.model_fields_set:
        current_user.phone = payload.phone
    if "upi_id" in payload.model_fields_set:
        current_user.upi_id = payload.upi_id
    if "upi_qr_code_data_url" in payload.model_fields_set:
        current_user.upi_qr_code_data_url = payload.upi_qr_code_data_url
    if payload.in_app_reminders_enabled is not None:
        current_user.in_app_reminders_enabled = payload.in_app_reminders_enabled
    if payload.payment_updates_enabled is not None:
        current_user.payment_updates_enabled = payload.payment_updates_enabled

    db.add(
        AuditLog(
            actor_id=current_user.id,
            action="auth.profile.update",
            target_type="user",
            target_id=current_user.id,
            metadata_json={"updated_fields": sorted(payload.model_fields_set)},
        )
    )
    db.commit()
    db.refresh(current_user)
    return UserResponse.model_validate(current_user)


@router.post("/change-password", response_model=MessageResponse)
def change_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    current_user.password_hash = hash_password(payload.new_password)
    db.add(
        AuditLog(
            actor_id=current_user.id,
            action="auth.password.change",
            target_type="user",
            target_id=current_user.id,
            metadata_json={},
        )
    )
    db.commit()
    return MessageResponse(message="Password updated successfully.")
