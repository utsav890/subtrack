"""Development seed script for SubTrack Phase 3A & 4A.

Creates Weekend Crew with 5 members (Sacha as group_admin; Arjun, Priya, Neha,
Rahul as members) and the "YouTube Premium Family" subscription totaling ₹1,290.
Reads primary admin/member credentials from environment variables and refuses to
run in production.
"""
from datetime import date, datetime, timezone
from decimal import Decimal

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
from app.core.security import canonicalize_email, hash_password
from app.models.audit_log import AuditLog
from app.models.group import Group, GroupMembership, GroupRole, MembershipStatus
from app.models.payment import GroupUpiSettings
from app.models.subscription import (
    BillingFrequency,
    Subscription,
    SubscriptionAssignment,
    SubscriptionStatus,
)
from app.models.user import User


def _get_or_create_user(db: Session, email: str, password: str, display_name: str, now: datetime) -> User:
    canon = canonicalize_email(email)
    user = db.query(User).filter(User.email == canon).first()
    if not user:
        user = User(
            email=canon,
            password_hash=hash_password(password),
            display_name=display_name,
            verified_at=now,
            is_active=True,
        )
        db.add(user)
        db.flush()
    return user


def seed_database(db: Session) -> dict[str, str]:
    now = datetime.now(timezone.utc)

    admin = _get_or_create_user(
        db, settings.SEED_ADMIN_EMAIL, settings.SEED_ADMIN_PASSWORD, "Sacha", now
    )
    neha = _get_or_create_user(
        db, settings.SEED_MEMBER_EMAIL, settings.SEED_MEMBER_PASSWORD, "Neha", now
    )
    arjun = _get_or_create_user(
        db, "arjun@subtrack.dev", settings.SEED_MEMBER_PASSWORD, "Arjun", now
    )
    priya = _get_or_create_user(
        db, "priya@subtrack.dev", settings.SEED_MEMBER_PASSWORD, "Priya", now
    )
    rahul = _get_or_create_user(
        db, "rahul@subtrack.dev", settings.SEED_MEMBER_PASSWORD, "Rahul", now
    )

    group = db.query(Group).filter(Group.name == "Weekend Crew").first()
    if not group:
        group = Group(name="Weekend Crew", created_by=admin.id)
        db.add(group)
        db.flush()

    upi = db.query(GroupUpiSettings).filter(GroupUpiSettings.group_id == group.id).first()
    if not upi:
        db.add(
            GroupUpiSettings(
                group_id=group.id,
                payee_name="Sacha",
                upi_id="sacha@okicici",
                updated_by=admin.id,
            )
        )

    member_roles = [
        (admin, GroupRole.group_admin, Decimal("290.00")),
        (arjun, GroupRole.member, Decimal("250.00")),
        (priya, GroupRole.member, Decimal("320.00")),
        (neha, GroupRole.member, Decimal("230.00")),
        (rahul, GroupRole.member, Decimal("200.00")),
    ]

    for user, role, _share in member_roles:
        existing_m = (
            db.query(GroupMembership)
            .filter(GroupMembership.user_id == user.id, GroupMembership.group_id == group.id)
            .first()
        )
        if not existing_m:
            db.add(
                GroupMembership(
                    user_id=user.id,
                    group_id=group.id,
                    role=role,
                    status=MembershipStatus.active,
                )
            )

    sub = (
        db.query(Subscription)
        .filter(
            Subscription.group_id == group.id,
            Subscription.name == "YouTube Premium Family",
        )
        .first()
    )
    if not sub:
        sub = Subscription(
            group_id=group.id,
            name="YouTube Premium Family",
            provider="YouTube",
            description="Family plan (up to 5 members) with unequal split.",
            price_amount=Decimal("1290.00"),
            currency="INR",
            billing_frequency=BillingFrequency.monthly,
            custom_interval_days=None,
            billing_day=15,
            next_renewal_date=date(2026, 12, 15),
            status=SubscriptionStatus.active,
            created_by=admin.id,
        )
        db.add(sub)
        db.flush()

    for user, _role, share in member_roles:
        existing_a = (
            db.query(SubscriptionAssignment)
            .filter(
                SubscriptionAssignment.subscription_id == sub.id,
                SubscriptionAssignment.member_user_id == user.id,
            )
            .first()
        )
        if not existing_a:
            db.add(
                SubscriptionAssignment(
                    subscription_id=sub.id,
                    member_user_id=user.id,
                    contribution_amount=share,
                )
            )

    db.add(
        AuditLog(
            group_id=group.id,
            actor_id=admin.id,
            action="seed.dev",
            target_type="group",
            target_id=group.id,
            metadata_json={"group_name": group.name, "subscription": sub.name},
        )
    )
    db.commit()
    return {
        "admin_email": admin.email,
        "member_email": neha.email,
        "group_id": group.id,
        "subscription_id": sub.id,
    }


def main() -> None:
    if settings.ENVIRONMENT == "production":
        raise RuntimeError("Refusing to run development seed script in production environment.")
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        result = seed_database(db)
        print(
            f"Seeded dev data: group={result['group_id']} admin={result['admin_email']} member={result['member_email']}"
        )
    finally:
        db.close()


if __name__ == "__main__":
    main()
