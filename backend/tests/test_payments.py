from decimal import Decimal
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog
from app.models.group import GroupMembership, GroupRole, MembershipStatus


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


def _setup_group_with_cycle(client: TestClient, db_session: Session):
    admin_tok, admin_id = _register(client, "sacha@example.com", "Sacha")
    neha_tok, neha_id = _register(client, "neha@example.com", "Neha")
    arjun_tok, arjun_id = _register(client, "arjun@example.com", "Arjun")
    viewer_tok, viewer_id = _register(client, "viewer@example.com", "Viewer")
    outsider_tok, _ = _register(client, "outsider@example.com", "Outsider")

    gid = client.post("/groups", json={"name": "Weekend Crew"}, headers=_auth(admin_tok)).json()["id"]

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
                {"member_user_id": neha_id, "contribution_amount": "230.00"},
                {"member_user_id": arjun_id, "contribution_amount": "250.00"},
            ],
        },
        headers=_auth(admin_tok),
    ).json()

    obs = client.post(
        f"/groups/{gid}/subscriptions/{sub['id']}/billing-cycles/generate",
        headers=_auth(admin_tok),
    ).json()["obligations"]

    neha_ob_id = next(o["id"] for o in obs if o["member_user_id"] == neha_id)
    arjun_ob_id = next(o["id"] for o in obs if o["member_user_id"] == arjun_id)

    return {
        "gid": gid,
        "admin_tok": admin_tok,
        "neha_tok": neha_tok,
        "arjun_tok": arjun_tok,
        "viewer_tok": viewer_tok,
        "outsider_tok": outsider_tok,
        "neha_ob_id": neha_ob_id,
        "arjun_ob_id": arjun_ob_id,
    }


def test_upi_settings_validation_and_authorization(client: TestClient, db_session: Session):
    ctx = _setup_group_with_cycle(client, db_session)
    gid = ctx["gid"]

    # Member, viewer, outsider cannot configure UPI settings
    for tok in (ctx["neha_tok"], ctx["viewer_tok"], ctx["outsider_tok"]):
        assert (
            client.put(
                f"/groups/{gid}/upi-settings",
                json={"payee_name": "Hacker", "upi_id": "hacker@okicici"},
                headers=_auth(tok),
            ).status_code
            == 403
        )

    # Viewer and outsider cannot read UPI settings
    assert client.get(f"/groups/{gid}/upi-settings", headers=_auth(ctx["viewer_tok"])).status_code == 403
    assert client.get(f"/groups/{gid}/upi-settings", headers=_auth(ctx["outsider_tok"])).status_code == 403

    # Invalid UPI VPA rejected
    bad_vpa = client.put(
        f"/groups/{gid}/upi-settings",
        json={"payee_name": "Sacha", "upi_id": "not-a-valid-upi"},
        headers=_auth(ctx["admin_tok"]),
    )
    assert bad_vpa.status_code == 422

    # Admin configures valid UPI settings
    ok = client.put(
        f"/groups/{gid}/upi-settings",
        json={"payee_name": "Sacha", "upi_id": "Sacha@OKICICI"},
        headers=_auth(ctx["admin_tok"]),
    )
    assert ok.status_code == 200
    assert ok.json()["upi_id"] == "sacha@okicici"
    assert ok.json()["qr_code_data_url"] is None

    # Invalid QR data URL rejected
    bad_qr = client.put(
        f"/groups/{gid}/upi-settings",
        json={
            "payee_name": "Sacha",
            "upi_id": "sacha@okicici",
            "qr_code_data_url": "https://evil.example/qr.png",
        },
        headers=_auth(ctx["admin_tok"]),
    )
    assert bad_qr.status_code == 422

    # Valid PNG data URL saved and returned in upi-settings & upi-instructions
    sample_qr = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
    with_qr = client.put(
        f"/groups/{gid}/upi-settings",
        json={
            "payee_name": "Sacha",
            "upi_id": "sacha@okicici",
            "qr_code_data_url": sample_qr,
        },
        headers=_auth(ctx["admin_tok"]),
    )
    assert with_qr.status_code == 200
    assert with_qr.json()["qr_code_data_url"] == sample_qr

    inst = client.get(
        f"/groups/{gid}/billing-obligations/{ctx['neha_ob_id']}/upi-instructions",
        headers=_auth(ctx["neha_tok"]),
    )
    assert inst.status_code == 200
    assert inst.json()["qr_code_data_url"] == sample_qr

    # Member (Arjun) saves personal UPI ID and custom QR code via PATCH /auth/me
    arjun_qr = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mNk+M9QzwAEjDAGACCKAoFF7wR8AAAAAElFTkSuQmCC"
    prof = client.patch(
        "/auth/me",
        json={"upi_id": "arjun@okaxis", "upi_qr_code_data_url": arjun_qr},
        headers=_auth(ctx["arjun_tok"]),
    )
    assert prof.status_code == 200
    assert prof.json()["upi_id"] == "arjun@okaxis"
    assert prof.json()["upi_qr_code_data_url"] == arjun_qr

    # One-time expense paid by Arjun routes Neha's UPI instructions to Arjun's UPI & QR
    arjun_me = client.get("/auth/me", headers=_auth(ctx["arjun_tok"])).json()
    neha_me = client.get("/auth/me", headers=_auth(ctx["neha_tok"])).json()
    exp = client.post(
        f"/groups/{gid}/subscriptions",
        json={
            "name": "Dinner Split",
            "provider": "Zomato",
            "expense_type": "one_time",
            "category": "food_groceries",
            "price_amount": "400.00",
            "currency": "INR",
            "billing_frequency": "one_time",
            "next_renewal_date": "2026-12-12",
            "paid_by_user_id": arjun_me["id"],
            "assignments": [
                {"member_user_id": arjun_me["id"], "contribution_amount": "200.00"},
                {"member_user_id": neha_me["id"], "contribution_amount": "200.00"},
            ],
        },
        headers=_auth(ctx["admin_tok"]),
    )
    assert exp.status_code == 201
    neha_obs = client.get(
        f"/groups/{gid}/my-billing-obligations", headers=_auth(ctx["neha_tok"])
    ).json()
    dinner_ob = next(o for o in neha_obs if o["subscription_name_snapshot"] == "Dinner Split")
    dinner_inst = client.get(
        f"/groups/{gid}/billing-obligations/{dinner_ob['id']}/upi-instructions",
        headers=_auth(ctx["neha_tok"]),
    )
    assert dinner_inst.status_code == 200
    assert dinner_inst.json()["payee_name"] == "Arjun"
    assert dinner_inst.json()["upi_id"] == "arjun@okaxis"
    assert dinner_inst.json()["qr_code_data_url"] == arjun_qr


def test_manual_upi_submission_duplicate_reject_approve_and_summary(
    client: TestClient, db_session: Session
):
    ctx = _setup_group_with_cycle(client, db_session)
    gid = ctx["gid"]
    admin_tok = ctx["admin_tok"]
    neha_tok = ctx["neha_tok"]
    arjun_tok = ctx["arjun_tok"]
    viewer_tok = ctx["viewer_tok"]
    outsider_tok = ctx["outsider_tok"]
    neha_ob_id = ctx["neha_ob_id"]

    # Configure UPI
    client.put(
        f"/groups/{gid}/upi-settings",
        json={"payee_name": "Sacha", "upi_id": "sacha@okicici"},
        headers=_auth(admin_tok),
    )

    # Neha gets UPI instructions; Arjun/viewer/outsider cannot
    inst = client.get(
        f"/groups/{gid}/billing-obligations/{neha_ob_id}/upi-instructions",
        headers=_auth(neha_tok),
    )
    assert inst.status_code == 200
    assert inst.json()["upi_id"] == "sacha@okicici"
    assert inst.json()["upi_deep_link"].startswith("upi://pay?pa=sacha@okicici")
    assert Decimal(inst.json()["amount"]) == Decimal("230.00")

    for tok in (arjun_tok, viewer_tok, outsider_tok):
        assert (
            client.get(
                f"/groups/{gid}/billing-obligations/{neha_ob_id}/upi-instructions",
                headers=_auth(tok),
            ).status_code
            == 403
        )

    # Arjun cannot submit against Neha's obligation
    assert (
        client.post(
            f"/groups/{gid}/billing-obligations/{neha_ob_id}/submissions",
            json={"upi_reference": "UTR999"},
            headers=_auth(arjun_tok),
        ).status_code
        == 403
    )

    # Neha submits UTR -> status pending_verification; obligation stays pending!
    sub1 = client.post(
        f"/groups/{gid}/billing-obligations/{neha_ob_id}/submissions",
        json={"upi_reference": "UTR123456789", "payment_note": "Paid via GPay"},
        headers=_auth(neha_tok),
    )
    assert sub1.status_code == 201, sub1.text
    sub1_id = sub1.json()["id"]
    assert sub1.json()["status"] == "pending_verification"
    assert sub1.json()["receipt_number"] is None

    ob_check = client.get(
        f"/groups/{gid}/billing-obligations/{neha_ob_id}",
        headers=_auth(neha_tok),
    ).json()
    assert ob_check["status"] == "pending"

    # Summary collected MUST still be 0.00 before admin confirmation
    sum1 = client.get(f"/groups/{gid}/billing-summary", headers=_auth(admin_tok)).json()
    assert Decimal(sum1["collected"]) == Decimal("0.00")

    # Duplicate active submission prevented (409)
    dup = client.post(
        f"/groups/{gid}/billing-obligations/{neha_ob_id}/submissions",
        json={"upi_reference": "UTR_DUP"},
        headers=_auth(neha_tok),
    )
    assert dup.status_code == 409

    # Member & viewer cannot approve/reject
    assert (
        client.post(
            f"/groups/{gid}/payment-submissions/{sub1_id}/approve",
            headers=_auth(neha_tok),
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/groups/{gid}/payment-submissions/{sub1_id}/reject",
            json={"reason": "Nope"},
            headers=_auth(viewer_tok),
        ).status_code
        == 403
    )

    # Admin reject requires reason >= 3 chars
    assert (
        client.post(
            f"/groups/{gid}/payment-submissions/{sub1_id}/reject",
            json={"reason": "no"},
            headers=_auth(admin_tok),
        ).status_code
        == 422
    )

    rej = client.post(
        f"/groups/{gid}/payment-submissions/{sub1_id}/reject",
        json={"reason": "UTR not found in statement"},
        headers=_auth(admin_tok),
    )
    assert rej.status_code == 200
    assert rej.json()["status"] == "rejected"
    assert rej.json()["rejection_reason"] == "UTR not found in statement"

    # After rejection, Neha can resubmit
    sub2 = client.post(
        f"/groups/{gid}/billing-obligations/{neha_ob_id}/submissions",
        json={"upi_reference": "UTR987654321", "payment_note": "Correct UTR"},
        headers=_auth(neha_tok),
    )
    assert sub2.status_code == 201
    sub2_id = sub2.json()["id"]

    # Cross-group denial on approve
    g2 = client.post("/groups", json={"name": "Other"}, headers=_auth(outsider_tok)).json()
    assert (
        client.post(
            f"/groups/{g2['id']}/payment-submissions/{sub2_id}/approve",
            headers=_auth(outsider_tok),
        ).status_code
        == 404
    )

    # Admin approves sub2 -> obligation becomes paid, receipt generated, summary updates
    app_res = client.post(
        f"/groups/{gid}/payment-submissions/{sub2_id}/approve",
        headers=_auth(admin_tok),
    )
    assert app_res.status_code == 200
    assert app_res.json()["status"] == "approved"
    assert app_res.json()["receipt_number"].startswith("SUB-")

    ob_paid = client.get(
        f"/groups/{gid}/billing-obligations/{neha_ob_id}",
        headers=_auth(neha_tok),
    ).json()
    assert ob_paid["status"] == "paid"
    assert ob_paid["settled_at"] is not None

    sum2 = client.get(f"/groups/{gid}/billing-summary", headers=_auth(admin_tok)).json()
    assert Decimal(sum2["collected"]) == Decimal("230.00")
    assert Decimal(sum2["pending"]) == Decimal("250.00")
    assert Decimal(sum2["expected"]) == Decimal("480.00")
    assert sum2["completion_rate"] > 40.0

    actions = {
        row.action
        for row in db_session.query(AuditLog).filter(AuditLog.group_id == gid).all()
    }
    assert {
        "group.upi_settings.update",
        "payment.submission.create",
        "payment.submission.reject",
        "payment.submission.approve",
    }.issubset(actions)
