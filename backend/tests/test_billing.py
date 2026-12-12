from datetime import date
from decimal import Decimal
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog
from app.models.billing import BillingObligation, ObligationStatus
from app.models.group import GroupMembership, GroupRole, MembershipStatus
from app.models.subscription import BillingFrequency, Subscription
from app.services.billing_service import apply_overdue_transitions, compute_billing_period


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _register(client: TestClient, email: str, name: str) -> tuple[str, str]:
    res = client.post(
        "/auth/register",
        json={"email": email, "password": "StrongPass123!", "display_name": name},
    )
    assert res.status_code == 201
    data = res.json()
    return data["access_token"], data["user"]["id"]


def _setup_group(client: TestClient, db_session: Session):
    admin_tok, admin_id = _register(client, "sacha@example.com", "Sacha")
    neha_tok, neha_id = _register(client, "neha@example.com", "Neha")
    arjun_tok, arjun_id = _register(client, "arjun@example.com", "Arjun")
    viewer_tok, viewer_id = _register(client, "viewer@example.com", "Viewer")
    outsider_tok, outsider_id = _register(client, "outsider@example.com", "Outsider")

    g = client.post("/groups", json={"name": "Weekend Crew"}, headers=_auth(admin_tok)).json()
    gid = g["id"]

    for uid, role in [
        (neha_id, GroupRole.member),
        (arjun_id, GroupRole.member),
        (viewer_id, GroupRole.viewer),
    ]:
        db_session.add(
            GroupMembership(
                user_id=uid,
                group_id=gid,
                role=role,
                status=MembershipStatus.active,
            )
        )
    db_session.commit()

    return {
        "gid": gid,
        "admin": (admin_tok, admin_id),
        "neha": (neha_tok, neha_id),
        "arjun": (arjun_tok, arjun_id),
        "viewer": (viewer_tok, viewer_id),
        "outsider": (outsider_tok, outsider_id),
    }


def test_cadence_period_calculations():
    # Monthly clamping Jan 31 -> Feb 28 (non-leap 2026) -> period_end Feb 27
    sub_m = Subscription(
        group_id="g",
        name="M",
        provider="P",
        price_amount=Decimal("100.00"),
        currency="INR",
        billing_frequency=BillingFrequency.monthly,
        next_renewal_date=date(2026, 1, 31),
        created_by="u",
    )
    ps, pe, due = compute_billing_period(sub_m)
    assert (ps, pe, due) == (date(2026, 1, 31), date(2026, 2, 27), date(2026, 1, 31))

    # Annual leap year Feb 29, 2024 -> Feb 28, 2025 -> period_end Feb 27, 2025
    sub_a = Subscription(
        group_id="g",
        name="A",
        provider="P",
        price_amount=Decimal("1200.00"),
        currency="INR",
        billing_frequency=BillingFrequency.annual,
        next_renewal_date=date(2024, 2, 29),
        created_by="u",
    )
    ps_a, pe_a, due_a = compute_billing_period(sub_a)
    assert (ps_a, pe_a, due_a) == (date(2024, 2, 29), date(2025, 2, 27), date(2024, 2, 29))

    # Custom 14 days
    sub_c = Subscription(
        group_id="g",
        name="C",
        provider="P",
        price_amount=Decimal("200.00"),
        currency="INR",
        billing_frequency=BillingFrequency.custom,
        custom_interval_days=14,
        next_renewal_date=date(2026, 12, 1),
        created_by="u",
    )
    ps_c, pe_c, due_c = compute_billing_period(sub_c)
    assert (ps_c, pe_c, due_c) == (date(2026, 12, 1), date(2026, 12, 14), date(2026, 12, 1))


def test_idempotent_generation_snapshot_immutability_and_db_uniqueness(
    client: TestClient, db_session: Session
):
    ctx = _setup_group(client, db_session)
    gid = ctx["gid"]
    admin_tok, admin_id = ctx["admin"]
    neha_tok, neha_id = ctx["neha"]
    _, arjun_id = ctx["arjun"]

    # Suspend Arjun before generation -> Arjun must NOT get an obligation
    arjun_m = (
        db_session.query(GroupMembership)
        .filter(GroupMembership.user_id == arjun_id, GroupMembership.group_id == gid)
        .one()
    )
    arjun_m.status = MembershipStatus.suspended
    db_session.commit()

    sub = client.post(
        f"/groups/{gid}/subscriptions",
        json={
            "name": "YouTube Premium Family",
            "provider": "YouTube",
            "price_amount": "1290.00",
            "currency": "INR",
            "billing_frequency": "monthly",
            "next_renewal_date": "2026-12-15",
            "assignments": [
                {"member_user_id": admin_id, "contribution_amount": "290.00"},
                {"member_user_id": neha_id, "contribution_amount": "230.00"},
            ],
        },
        headers=_auth(admin_tok),
    ).json()
    sub_id = sub["id"]

    # First generation creates 2 obligations
    gen1 = client.post(
        f"/groups/{gid}/subscriptions/{sub_id}/billing-cycles/generate",
        headers=_auth(admin_tok),
    )
    assert gen1.status_code == 200, gen1.text
    d1 = gen1.json()
    assert d1["idempotent_replay"] is False
    assert d1["obligations_count"] == 2
    cycle_id = d1["cycle_id"]

    # Second generation for same period is idempotent (no duplicates)
    gen2 = client.post(
        f"/groups/{gid}/subscriptions/{sub_id}/billing-cycles/generate",
        headers=_auth(admin_tok),
    )
    assert gen2.status_code == 200
    d2 = gen2.json()
    assert d2["idempotent_replay"] is True
    assert d2["cycle_id"] == cycle_id
    assert d2["obligations_count"] == 2

    # Edit subscription name & Neha's assignment amount -> historical obligation must NOT change
    client.patch(
        f"/groups/{gid}/subscriptions/{sub_id}",
        json={"name": "YT Premium Renamed", "price_amount": "1500.00"},
        headers=_auth(admin_tok),
    )
    neha_assign_id = next(a["id"] for a in sub["assignments"] if a["member_user_id"] == neha_id)
    client.patch(
        f"/groups/{gid}/subscriptions/{sub_id}/assignments/{neha_assign_id}",
        json={"contribution_amount": "350.00"},
        headers=_auth(admin_tok),
    )

    neha_obs = client.get(f"/groups/{gid}/my-billing-obligations", headers=_auth(neha_tok)).json()
    assert len(neha_obs) == 1
    assert neha_obs[0]["subscription_name_snapshot"] == "YouTube Premium Family"
    assert Decimal(neha_obs[0]["amount"]) == Decimal("230.00")

    # Direct DB uniqueness check prevents duplicate obligation for same member/period
    dup = BillingObligation(
        group_id=gid,
        subscription_id=sub_id,
        billing_cycle_id=cycle_id,
        member_user_id=neha_id,
        subscription_name_snapshot="Dup",
        provider_snapshot="P",
        billing_period_start=date(2026, 12, 15),
        billing_period_end=date(2027, 1, 14),
        amount=Decimal("230.00"),
        currency="INR",
        due_date=date(2026, 12, 15),
        status=ObligationStatus.pending,
    )
    db_session.add(dup)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_authorization_overdue_waive_cancel_summary_and_audit_logs(
    client: TestClient, db_session: Session
):
    ctx = _setup_group(client, db_session)
    gid = ctx["gid"]
    admin_tok, admin_id = ctx["admin"]
    neha_tok, neha_id = ctx["neha"]
    arjun_tok, arjun_id = ctx["arjun"]
    viewer_tok, _ = ctx["viewer"]
    outsider_tok, _ = ctx["outsider"]

    sub = client.post(
        f"/groups/{gid}/subscriptions",
        json={
            "name": "YouTube Premium Family",
            "provider": "YouTube",
            "price_amount": "1290.00",
            "currency": "INR",
            "billing_frequency": "monthly",
            "next_renewal_date": "2026-12-15",
            "assignments": [
                {"member_user_id": admin_id, "contribution_amount": "290.00"},
                {"member_user_id": neha_id, "contribution_amount": "230.00"},
                {"member_user_id": arjun_id, "contribution_amount": "250.00"},
            ],
        },
        headers=_auth(admin_tok),
    ).json()
    sub_id = sub["id"]

    # Member / viewer / outsider cannot generate cycles
    for tok in (neha_tok, viewer_tok, outsider_tok):
        assert (
            client.post(
                f"/groups/{gid}/subscriptions/{sub_id}/billing-cycles/generate",
                headers=_auth(tok),
            ).status_code
            == 403
        )

    obs = client.post(
        f"/groups/{gid}/subscriptions/{sub_id}/billing-cycles/generate",
        headers=_auth(admin_tok),
    ).json()["obligations"]

    neha_ob_id = next(o["id"] for o in obs if o["member_user_id"] == neha_id)
    arjun_ob_id = next(o["id"] for o in obs if o["member_user_id"] == arjun_id)

    # Viewer cannot read billing obligations or summary
    assert client.get(f"/groups/{gid}/billing-obligations", headers=_auth(viewer_tok)).status_code == 403
    assert client.get(f"/groups/{gid}/my-billing-obligations", headers=_auth(viewer_tok)).status_code == 403
    assert (
        client.get(f"/groups/{gid}/billing-obligations/{neha_ob_id}", headers=_auth(viewer_tok)).status_code
        == 403
    )
    assert client.get(f"/groups/{gid}/billing-summary", headers=_auth(viewer_tok)).status_code == 403

    # Member can read own obligation, denied on Arjun's obligation & admin list
    assert client.get(f"/groups/{gid}/billing-obligations", headers=_auth(neha_tok)).status_code == 403
    assert (
        client.get(f"/groups/{gid}/billing-obligations/{neha_ob_id}", headers=_auth(neha_tok)).status_code
        == 200
    )
    assert (
        client.get(f"/groups/{gid}/billing-obligations/{arjun_ob_id}", headers=_auth(neha_tok)).status_code
        == 403
    )

    # Cross-group denial
    g2 = client.post("/groups", json={"name": "Other"}, headers=_auth(outsider_tok)).json()
    assert (
        client.get(
            f"/groups/{g2['id']}/billing-obligations/{neha_ob_id}", headers=_auth(outsider_tok)
        ).status_code
        == 404
    )

    # Overdue transition when IST date is past due_date (2026-12-16 > 2026-12-15)
    transitioned = apply_overdue_transitions(
        db_session, group_id=gid, today_ist=date(2026, 12, 16)
    )
    assert transitioned == 3

    # Waive requires valid reason (>= 3 chars)
    bad_waive = client.post(
        f"/groups/{gid}/billing-obligations/{neha_ob_id}/waive",
        json={"reason": "ok"},
        headers=_auth(admin_tok),
    )
    assert bad_waive.status_code == 422

    waived = client.post(
        f"/groups/{gid}/billing-obligations/{neha_ob_id}/waive",
        json={"reason": "Covered group dinner instead"},
        headers=_auth(admin_tok),
    )
    assert waived.status_code == 200
    assert waived.json()["status"] == "waived"
    assert waived.json()["settled_at"] is not None

    # Cannot waive/cancel an already waived obligation
    assert (
        client.post(
            f"/groups/{gid}/billing-obligations/{neha_ob_id}/cancel",
            json={"reason": "Too late"},
            headers=_auth(admin_tok),
        ).status_code
        == 409
    )

    # Cancel Arjun's obligation
    cancelled = client.post(
        f"/groups/{gid}/billing-obligations/{arjun_ob_id}/cancel",
        json={"reason": "Left plan mid-month"},
        headers=_auth(admin_tok),
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"

    # Admin summary: collected MUST remain 0.00; expected = overdue(290) + waived(230) = 520.00
    summary = client.get(f"/groups/{gid}/billing-summary", headers=_auth(admin_tok)).json()
    assert Decimal(summary["collected"]) == Decimal("0.00")
    assert Decimal(summary["overdue"]) == Decimal("290.00")
    assert Decimal(summary["waived"]) == Decimal("230.00")
    assert Decimal(summary["cancelled"]) == Decimal("250.00")
    assert Decimal(summary["expected"]) == Decimal("520.00")

    actions = {
        row.action
        for row in db_session.query(AuditLog).filter(AuditLog.group_id == gid).all()
    }
    assert {
        "billing.cycle.generate",
        "billing.obligation.overdue",
        "billing.obligation.waived",
        "billing.obligation.cancelled",
    }.issubset(actions)
