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


def _create_group_with_members(client: TestClient, db_session: Session):
    admin_tok, admin_id = _register(client, "sacha@example.com", "Sacha")
    member_tok, member_id = _register(client, "neha@example.com", "Neha")
    other_member_tok, other_member_id = _register(client, "arjun@example.com", "Arjun")
    viewer_tok, viewer_id = _register(client, "viewer@example.com", "Viewer")
    outsider_tok, outsider_id = _register(client, "outsider@example.com", "Outsider")

    g = client.post("/groups", json={"name": "Weekend Crew"}, headers=_auth(admin_tok))
    assert g.status_code == 201
    group_id = g.json()["id"]

    for uid, role in [
        (member_id, GroupRole.member),
        (other_member_id, GroupRole.member),
        (viewer_id, GroupRole.viewer),
    ]:
        db_session.add(
            GroupMembership(
                user_id=uid,
                group_id=group_id,
                role=role,
                status=MembershipStatus.active,
            )
        )
    db_session.commit()

    return {
        "group_id": group_id,
        "admin": (admin_tok, admin_id),
        "member": (member_tok, member_id),
        "other_member": (other_member_tok, other_member_id),
        "viewer": (viewer_tok, viewer_id),
        "outsider": (outsider_tok, outsider_id),
    }


def test_subscription_crud_validation_assignments_and_audit_logs(
    client: TestClient, db_session: Session
):
    ctx = _create_group_with_members(client, db_session)
    gid = ctx["group_id"]
    admin_tok, admin_id = ctx["admin"]
    _, member_id = ctx["member"]
    _, other_member_id = ctx["other_member"]

    # Validation: custom frequency requires custom_interval_days
    bad_custom = client.post(
        f"/groups/{gid}/subscriptions",
        json={
            "name": "Bad Plan",
            "provider": "Test",
            "price_amount": "500.00",
            "currency": "INR",
            "billing_frequency": "custom",
            "next_renewal_date": "2026-12-20",
        },
        headers=_auth(admin_tok),
    )
    assert bad_custom.status_code == 422

    # Validation: non-custom frequency rejects custom_interval_days
    bad_monthly = client.post(
        f"/groups/{gid}/subscriptions",
        json={
            "name": "Bad Monthly",
            "provider": "Test",
            "price_amount": "500.00",
            "currency": "INR",
            "billing_frequency": "monthly",
            "custom_interval_days": 14,
            "next_renewal_date": "2026-12-20",
        },
        headers=_auth(admin_tok),
    )
    assert bad_monthly.status_code == 422

    # Create YouTube Premium Family with unequal shares
    create_res = client.post(
        f"/groups/{gid}/subscriptions",
        json={
            "name": "YouTube Premium Family",
            "provider": "YouTube",
            "description": "Shared family plan",
            "price_amount": "1290.00",
            "currency": "INR",
            "billing_frequency": "monthly",
            "billing_day": 15,
            "next_renewal_date": "2026-12-15",
            "assignments": [
                {"member_user_id": admin_id, "contribution_amount": "290.00"},
                {"member_user_id": member_id, "contribution_amount": "230.00"},
            ],
        },
        headers=_auth(admin_tok),
    )
    assert create_res.status_code == 201, create_res.text
    sub = create_res.json()
    sub_id = sub["id"]
    assert Decimal(sub["price_amount"]) == Decimal("1290.00")
    assert len(sub["assignments"]) == 2

    # Duplicate assignment prevented (409)
    dup_assign = client.post(
        f"/groups/{gid}/subscriptions/{sub_id}/assignments",
        json={"member_user_id": member_id, "contribution_amount": "200.00"},
        headers=_auth(admin_tok),
    )
    assert dup_assign.status_code == 409

    # Add assignment for other_member
    add_assign = client.post(
        f"/groups/{gid}/subscriptions/{sub_id}/assignments",
        json={"member_user_id": other_member_id, "contribution_amount": "250.00"},
        headers=_auth(admin_tok),
    )
    assert add_assign.status_code == 201
    assign_id = add_assign.json()["id"]

    # Update assignment contribution amount
    upd_assign = client.patch(
        f"/groups/{gid}/subscriptions/{sub_id}/assignments/{assign_id}",
        json={"contribution_amount": "275.00"},
        headers=_auth(admin_tok),
    )
    assert upd_assign.status_code == 200
    assert Decimal(upd_assign.json()["contribution_amount"]) == Decimal("275.00")

    # Edit subscription & pause
    patch_sub = client.patch(
        f"/groups/{gid}/subscriptions/{sub_id}",
        json={"status": "paused", "price_amount": "1350.00"},
        headers=_auth(admin_tok),
    )
    assert patch_sub.status_code == 200
    assert patch_sub.json()["status"] == "paused"
    assert Decimal(patch_sub.json()["price_amount"]) == Decimal("1350.00")

    # Delete assignment
    del_assign = client.delete(
        f"/groups/{gid}/subscriptions/{sub_id}/assignments/{assign_id}",
        headers=_auth(admin_tok),
    )
    assert del_assign.status_code == 204

    # Archive -> excluded from default list, included when include_archived=true, blocks edits
    arch = client.post(f"/groups/{gid}/subscriptions/{sub_id}/archive", headers=_auth(admin_tok))
    assert arch.status_code == 200
    assert arch.json()["status"] == "archived"

    default_list = client.get(f"/groups/{gid}/subscriptions", headers=_auth(admin_tok))
    assert len(default_list.json()) == 0

    with_arch = client.get(
        f"/groups/{gid}/subscriptions?include_archived=true", headers=_auth(admin_tok)
    )
    assert len(with_arch.json()) == 1

    edit_archived = client.patch(
        f"/groups/{gid}/subscriptions/{sub_id}",
        json={"name": "Should Fail"},
        headers=_auth(admin_tok),
    )
    assert edit_archived.status_code == 409

    # Restore -> active again
    rest = client.post(f"/groups/{gid}/subscriptions/{sub_id}/restore", headers=_auth(admin_tok))
    assert rest.status_code == 200
    assert rest.json()["status"] == "active"

    # Verify audit logs recorded
    actions = {
        row.action
        for row in db_session.query(AuditLog).filter(AuditLog.group_id == gid).all()
    }
    assert {
        "subscription.create",
        "subscription.update",
        "subscription.archive",
        "subscription.restore",
        "subscription.assignment.create",
        "subscription.assignment.update",
        "subscription.assignment.delete",
    }.issubset(actions)


def test_role_authorization_member_filtering_suspended_and_cross_group_denial(
    client: TestClient, db_session: Session
):
    ctx = _create_group_with_members(client, db_session)
    gid = ctx["group_id"]
    admin_tok, _ = ctx["admin"]
    member_tok, member_id = ctx["member"]
    other_member_tok, other_member_id = ctx["other_member"]
    viewer_tok, _ = ctx["viewer"]
    outsider_tok, outsider_id = ctx["outsider"]

    # Create two subscriptions: Sub A assigned to Neha & Arjun; Sub B assigned ONLY to Arjun
    sub_a = client.post(
        f"/groups/{gid}/subscriptions",
        json={
            "name": "YouTube Premium Family",
            "provider": "YouTube",
            "price_amount": "1290.00",
            "currency": "INR",
            "billing_frequency": "monthly",
            "next_renewal_date": "2026-12-15",
            "assignments": [
                {"member_user_id": member_id, "contribution_amount": "230.00"},
                {"member_user_id": other_member_id, "contribution_amount": "250.00"},
            ],
        },
        headers=_auth(admin_tok),
    ).json()

    sub_b = client.post(
        f"/groups/{gid}/subscriptions",
        json={
            "name": "Spotify Duo",
            "provider": "Spotify",
            "price_amount": "149.00",
            "currency": "INR",
            "billing_frequency": "monthly",
            "next_renewal_date": "2026-12-20",
            "assignments": [
                {"member_user_id": other_member_id, "contribution_amount": "149.00"},
            ],
        },
        headers=_auth(admin_tok),
    ).json()

    # Outsider cannot read or mutate
    assert client.get(f"/groups/{gid}/subscriptions", headers=_auth(outsider_tok)).status_code == 403
    assert (
        client.get(
            f"/groups/{gid}/subscriptions/{sub_a['id']}", headers=_auth(outsider_tok)
        ).status_code
        == 403
    )

    # Admin cannot assign outsider who is not an active member of the group
    bad_assign = client.post(
        f"/groups/{gid}/subscriptions/{sub_a['id']}/assignments",
        json={"member_user_id": outsider_id, "contribution_amount": "100.00"},
        headers=_auth(admin_tok),
    )
    assert bad_assign.status_code == 400

    # Viewer can read group subscriptions, but cannot mutate
    viewer_list = client.get(f"/groups/{gid}/subscriptions", headers=_auth(viewer_tok))
    assert viewer_list.status_code == 200
    assert len(viewer_list.json()) == 2
    assert (
        client.post(
            f"/groups/{gid}/subscriptions",
            json={
                "name": "Unauthorized",
                "provider": "X",
                "price_amount": "100.00",
                "currency": "INR",
                "billing_frequency": "monthly",
                "next_renewal_date": "2026-12-20",
            },
            headers=_auth(viewer_tok),
        ).status_code
        == 403
    )

    # Member (Neha) sees ONLY Sub A and ONLY her own assignment (never Arjun's share)
    neha_list = client.get(f"/groups/{gid}/subscriptions", headers=_auth(member_tok))
    assert neha_list.status_code == 200
    assert len(neha_list.json()) == 1
    assert neha_list.json()[0]["id"] == sub_a["id"]
    assert len(neha_list.json()[0]["assignments"]) == 1
    assert neha_list.json()[0]["assignments"][0]["member_user_id"] == member_id

    # Member cannot fetch Sub B (not assigned)
    assert (
        client.get(
            f"/groups/{gid}/subscriptions/{sub_b['id']}", headers=_auth(member_tok)
        ).status_code
        == 403
    )

    # Member cannot mutate
    assert (
        client.post(
            f"/groups/{gid}/subscriptions/{sub_a['id']}/archive", headers=_auth(member_tok)
        ).status_code
        == 403
    )

    # Cross-group isolation: create second group and verify Sub A cannot be accessed via second group
    g2 = client.post("/groups", json={"name": "Other Group"}, headers=_auth(outsider_tok)).json()
    assert (
        client.get(
            f"/groups/{g2['id']}/subscriptions/{sub_a['id']}", headers=_auth(outsider_tok)
        ).status_code
        == 404
    )

    # Suspend Arjun's membership -> Arjun is denied access
    arjun_m = (
        db_session.query(GroupMembership)
        .filter(GroupMembership.user_id == other_member_id, GroupMembership.group_id == gid)
        .first()
    )
    assert arjun_m is not None
    arjun_m.status = MembershipStatus.suspended
    db_session.commit()

    assert (
        client.get(f"/groups/{gid}/my-subscriptions", headers=_auth(other_member_tok)).status_code
        == 403
    )


def test_delete_subscription_protection_and_audit(client: TestClient, db_session: Session):
    ctx = _create_group_with_members(client, db_session)
    gid = ctx["group_id"]
    admin_tok, _ = ctx["admin"]
    member_tok, member_id = ctx["member"]
    viewer_tok, _ = ctx["viewer"]

    # Unused subscription can be deleted by admin (not member/viewer)
    unused = client.post(
        f"/groups/{gid}/subscriptions",
        json={
            "name": "Unused Plan",
            "provider": "Test",
            "price_amount": "199.00",
            "currency": "INR",
            "billing_frequency": "monthly",
            "next_renewal_date": "2026-12-20",
            "assignments": [{"member_user_id": member_id, "contribution_amount": "199.00"}],
        },
        headers=_auth(admin_tok),
    ).json()

    assert (
        client.delete(
            f"/groups/{gid}/subscriptions/{unused['id']}", headers=_auth(member_tok)
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/groups/{gid}/subscriptions/{unused['id']}", headers=_auth(viewer_tok)
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/groups/{gid}/subscriptions/{unused['id']}", headers=_auth(admin_tok)
        ).status_code
        == 204
    )
    assert (
        client.get(
            f"/groups/{gid}/subscriptions/{unused['id']}", headers=_auth(admin_tok)
        ).status_code
        == 404
    )

    # Subscription with billing cycle cannot be deleted -> 409 advising Archive
    billed = client.post(
        f"/groups/{gid}/subscriptions",
        json={
            "name": "Billed Plan",
            "provider": "Test",
            "price_amount": "299.00",
            "currency": "INR",
            "billing_frequency": "monthly",
            "next_renewal_date": "2026-12-20",
            "assignments": [{"member_user_id": member_id, "contribution_amount": "299.00"}],
        },
        headers=_auth(admin_tok),
    ).json()
    assert (
        client.post(
            f"/groups/{gid}/subscriptions/{billed['id']}/billing-cycles/generate",
            headers=_auth(admin_tok),
        ).status_code
        == 200
    )

    conflict = client.delete(
        f"/groups/{gid}/subscriptions/{billed['id']}", headers=_auth(admin_tok)
    )
    assert conflict.status_code == 409
    assert "Archive it instead" in conflict.json()["detail"]

    actions = {
        row.action
        for row in db_session.query(AuditLog).filter(AuditLog.group_id == gid).all()
    }
    assert "subscription.delete" in actions
