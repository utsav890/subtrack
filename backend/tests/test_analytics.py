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


def _setup_analytics_group(client: TestClient, db_session: Session):
    admin_tok, admin_id = _register(client, "sacha@example.com", "Sacha")
    neha_tok, neha_id = _register(client, "neha@example.com", "Neha")
    arjun_tok, arjun_id = _register(client, "arjun@example.com", "Arjun")
    viewer_tok, viewer_id = _register(client, "viewer@example.com", "Viewer")
    outsider_tok, _ = _register(client, "outsider@example.com", "Outsider")

    gid = client.post(
        "/groups", json={"name": "Weekend Crew"}, headers=_auth(admin_tok)
    ).json()["id"]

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

    client.put(
        f"/groups/{gid}/upi-settings",
        json={"payee_name": "Sacha", "upi_id": "sacha@okicici"},
        headers=_auth(admin_tok),
    )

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

    # Neha submits payment and admin approves -> ₹230 collected
    neha_sub_res = client.post(
        f"/groups/{gid}/billing-obligations/{neha_ob_id}/submissions",
        json={"upi_reference": "UTR123456789", "payment_note": "Paid via GPay"},
        headers=_auth(neha_tok),
    )
    assert neha_sub_res.status_code == 201, neha_sub_res.text
    neha_sub = neha_sub_res.json()
    approve_res = client.post(
        f"/groups/{gid}/payment-submissions/{neha_sub['id']}/approve",
        json={"review_note": "Verified"},
        headers=_auth(admin_tok),
    )
    assert approve_res.status_code == 200, approve_res.text

    # Arjun submits payment but NOT yet approved -> still pending, ₹0 collected from Arjun
    arjun_sub_res = client.post(
        f"/groups/{gid}/billing-obligations/{arjun_ob_id}/submissions",
        json={"upi_reference": "UTR999999999", "payment_note": "Pending check"},
        headers=_auth(arjun_tok),
    )
    assert arjun_sub_res.status_code == 201, arjun_sub_res.text

    return {
        "gid": gid,
        "admin_tok": admin_tok,
        "admin_id": admin_id,
        "neha_tok": neha_tok,
        "neha_id": neha_id,
        "arjun_tok": arjun_tok,
        "arjun_id": arjun_id,
        "viewer_tok": viewer_tok,
        "outsider_tok": outsider_tok,
        "sub_id": sub["id"],
        "neha_ob_id": neha_ob_id,
        "arjun_ob_id": arjun_ob_id,
    }


def test_overview_totals_and_role_access(client: TestClient, db_session: Session):
    ctx = _setup_analytics_group(client, db_session)
    gid = ctx["gid"]

    res = client.get(f"/groups/{gid}/overview", headers=_auth(ctx["admin_tok"]))
    assert res.status_code == 200
    data = res.json()

    assert data["summary"]["expected"] == "480.00"
    assert data["summary"]["collected"] == "230.00"
    assert data["summary"]["pending"] == "250.00"
    assert data["summary"]["overdue"] == "0.00"
    assert len(data["pending_obligations"]) == 1
    assert data["pending_obligations"][0]["member_user_id"] == ctx["arjun_id"]
    assert len(data["recent_approved_payments"]) == 1
    assert data["recent_approved_payments"][0]["amount"] == "230.00"
    assert len(data["upcoming_due_dates"]) == 1
    assert len(data["monthly_breakdown"]) == 1
    assert len(data["recent_activity"]) >= 1

    # Member, Viewer, and Outsider denied
    for tok in [ctx["neha_tok"], ctx["viewer_tok"], ctx["outsider_tok"]]:
        deny = client.get(f"/groups/{gid}/overview", headers=_auth(tok))
        assert deny.status_code == 403


def test_audit_logs_pagination_filters_and_redaction(
    client: TestClient, db_session: Session
):
    ctx = _setup_analytics_group(client, db_session)
    gid = ctx["gid"]

    # Insert an audit log with sensitive keys to verify redaction
    db_session.add(
        AuditLog(
            group_id=gid,
            actor_id=ctx["admin_id"],
            action="payment.submission.created",
            target_type="payment_submission",
            target_id="sub-1",
            metadata_json={
                "upi_reference": "SECRET-UTR-123",
                "payment_note": "Private note",
                "token": "jwt-secret",
                "password": "my-password",
                "amount": "230.00",
            },
        )
    )
    db_session.commit()

    # Pagination
    p1 = client.get(
        f"/groups/{gid}/audit-logs?page=1&page_size=2",
        headers=_auth(ctx["admin_tok"]),
    )
    assert p1.status_code == 200
    body = p1.json()
    assert body["page"] == 1
    assert body["page_size"] == 2
    assert len(body["items"]) == 2
    assert body["total"] >= 4
    assert body["total_pages"] >= 2

    # Category filter & redaction check
    filtered = client.get(
        f"/groups/{gid}/audit-logs?category=payment",
        headers=_auth(ctx["admin_tok"]),
    )
    assert filtered.status_code == 200
    items = filtered.json()["items"]
    assert len(items) >= 1
    for item in items:
        assert item["action"].startswith("payment.")
        meta_str = str(item["safe_metadata"])
        assert "SECRET-UTR-123" not in meta_str
        assert "Private note" not in meta_str
        assert "jwt-secret" not in meta_str
        assert "my-password" not in meta_str

    # Actor & target_type filter
    by_actor = client.get(
        f"/groups/{gid}/audit-logs?actor_id={ctx['admin_id']}&target_type=payment_submission",
        headers=_auth(ctx["admin_tok"]),
    )
    assert by_actor.status_code == 200
    assert by_actor.json()["total"] >= 1

    # Member/viewer denied
    assert (
        client.get(
            f"/groups/{gid}/audit-logs", headers=_auth(ctx["neha_tok"])
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/groups/{gid}/audit-logs", headers=_auth(ctx["viewer_tok"])
        ).status_code
        == 403
    )


def test_reports_and_csv_export_formula_injection(
    client: TestClient, db_session: Session
):
    ctx = _setup_analytics_group(client, db_session)
    gid = ctx["gid"]

    # Create a subscription with formula-injection payload in name
    inj_sub = client.post(
        f"/groups/{gid}/subscriptions",
        json={
            "name": "=CMD('calc')",
            "provider": "+EvilProvider",
            "price_amount": "100.00",
            "currency": "INR",
            "billing_frequency": "monthly",
            "next_renewal_date": "2026-12-20",
            "assignments": [
                {"member_user_id": ctx["neha_id"], "contribution_amount": "100.00"}
            ],
        },
        headers=_auth(ctx["admin_tok"]),
    )
    assert inj_sub.status_code == 201

    # All 4 report types succeed for admin
    for rtype in ["obligations", "payments", "subscriptions", "member-balances"]:
        r = client.get(
            f"/groups/{gid}/reports/{rtype}", headers=_auth(ctx["admin_tok"])
        )
        assert r.status_code == 200
        assert r.json()["report_type"] == rtype
        assert r.json()["total"] >= 1

    # Export CSV for subscriptions -> verify formula escaping, headers, and audit log
    csv_res = client.get(
        f"/groups/{gid}/reports/subscriptions/export.csv",
        headers=_auth(ctx["admin_tok"]),
    )
    assert csv_res.status_code == 200
    assert csv_res.headers["content-type"].startswith("text/csv")
    assert "attachment; filename=\"subtrack-subscriptions-" in csv_res.headers["content-disposition"]
    csv_text = csv_res.text
    assert "'=CMD('calc')" in csv_text
    assert "'+EvilProvider" in csv_text

    # Verify export logged in AuditLog
    export_logs = (
        db_session.query(AuditLog)
        .filter(AuditLog.group_id == gid, AuditLog.action == "export.csv.download")
        .all()
    )
    assert len(export_logs) == 1
    assert export_logs[0].metadata_json["report_type"] == "subscriptions"

    # Member/viewer/outsider cannot access reports or export
    for tok in [ctx["neha_tok"], ctx["viewer_tok"], ctx["outsider_tok"]]:
        assert (
            client.get(
                f"/groups/{gid}/reports/obligations", headers=_auth(tok)
            ).status_code
            == 403
        )
        assert (
            client.get(
                f"/groups/{gid}/reports/obligations/export.csv", headers=_auth(tok)
            ).status_code
            == 403
        )
