from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import hash_token
from app.models.invitation import Invitation


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _register(client: TestClient, email: str, name: str) -> tuple[str, str]:
    res = client.post(
        "/auth/register",
        json={"email": email, "password": "StrongPass123!", "display_name": name},
    )
    assert res.status_code == 201
    data = res.json()
    return data["access_token"], data["user"]["id"]


def test_protected_group_routes_and_cross_group_denial(client: TestClient):
    assert client.get("/groups").status_code == 401

    sacha_tok, _ = _register(client, "sacha@example.com", "Sacha")
    arjun_tok, _ = _register(client, "arjun@example.com", "Arjun")

    # Sacha creates Weekend Crew
    g_res = client.post(
        "/groups",
        json={"name": "Weekend Crew"},
        headers=_auth_header(sacha_tok),
    )
    assert g_res.status_code == 201
    group_id = g_res.json()["id"]
    assert g_res.json()["my_role"] == "group_admin"

    # Arjun is NOT a member and must be denied cross-group access
    assert client.get(f"/groups/{group_id}", headers=_auth_header(arjun_tok)).status_code == 403
    assert (
        client.get(f"/groups/{group_id}/members", headers=_auth_header(arjun_tok)).status_code
        == 403
    )
    assert (
        client.post(
            f"/groups/{group_id}/invitations",
            json={"email": "outsider@example.com", "intended_role": "member"},
            headers=_auth_header(arjun_tok),
        ).status_code
        == 403
    )


def test_invitation_one_time_acceptance_role_enforcement_and_expiration(
    client: TestClient, db_session: Session
):
    sacha_tok, _ = _register(client, "sacha@example.com", "Sacha")
    neha_tok, _ = _register(client, "neha@example.com", "Neha")
    outsider_tok, _ = _register(client, "outsider@example.com", "Outsider")

    g_res = client.post(
        "/groups",
        json={"name": "Weekend Crew"},
        headers=_auth_header(sacha_tok),
    )
    group_id = g_res.json()["id"]

    # Create invitation for Neha
    inv_res = client.post(
        f"/groups/{group_id}/invitations",
        json={"email": "Neha@Example.com", "intended_role": "member"},
        headers=_auth_header(sacha_tok),
    )
    assert inv_res.status_code == 201
    invite_token = inv_res.json()["invite_token"]

    # Outsider cannot accept Neha's invitation
    wrong_user = client.post(
        "/invitations/accept",
        json={"token": invite_token},
        headers=_auth_header(outsider_tok),
    )
    assert wrong_user.status_code == 403

    # Neha accepts once -> succeeds
    accept = client.post(
        "/invitations/accept",
        json={"token": invite_token},
        headers=_auth_header(neha_tok),
    )
    assert accept.status_code == 200
    assert accept.json()["group_id"] == group_id
    assert accept.json()["role"] == "member"

    # Re-accepting the same one-time token fails
    second_accept = client.post(
        "/invitations/accept",
        json={"token": invite_token},
        headers=_auth_header(neha_tok),
    )
    assert second_accept.status_code == 409

    # Neha can list members of Weekend Crew, but as 'member' cannot invite others
    members = client.get(f"/groups/{group_id}/members", headers=_auth_header(neha_tok))
    assert members.status_code == 200
    assert len(members.json()) == 2

    member_invite = client.post(
        f"/groups/{group_id}/invitations",
        json={"email": "rahul@example.com", "intended_role": "member"},
        headers=_auth_header(neha_tok),
    )
    assert member_invite.status_code == 403

    # Expired invitation must be rejected (410 Gone)
    exp_inv = client.post(
        f"/groups/{group_id}/invitations",
        json={"email": "outsider@example.com", "intended_role": "member"},
        headers=_auth_header(sacha_tok),
    )
    exp_token = exp_inv.json()["invite_token"]
    inv_row = db_session.query(Invitation).filter(Invitation.token_hash == hash_token(exp_token)).first()
    assert inv_row is not None
    inv_row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    db_session.commit()

    exp_accept = client.post(
        "/invitations/accept",
        json={"token": exp_token},
        headers=_auth_header(outsider_tok),
    )
    assert exp_accept.status_code == 410


def test_suspended_membership_is_denied_group_access(client: TestClient, db_session: Session):
    from app.models.group import GroupMembership, MembershipStatus

    sacha_tok, _ = _register(client, "sacha@example.com", "Sacha")
    neha_tok, neha_id = _register(client, "neha@example.com", "Neha")

    g_res = client.post("/groups", json={"name": "Weekend Crew"}, headers=_auth_header(sacha_tok))
    group_id = g_res.json()["id"]

    inv = client.post(
        f"/groups/{group_id}/invitations",
        json={"email": "neha@example.com", "intended_role": "member"},
        headers=_auth_header(sacha_tok),
    )
    assert (
        client.post(
            "/invitations/accept",
            json={"token": inv.json()["invite_token"]},
            headers=_auth_header(neha_tok),
        ).status_code
        == 200
    )

    # Suspend Neha's membership
    membership = (
        db_session.query(GroupMembership)
        .filter(GroupMembership.user_id == neha_id, GroupMembership.group_id == group_id)
        .first()
    )
    assert membership is not None
    membership.status = MembershipStatus.suspended
    db_session.commit()

    assert client.get(f"/groups/{group_id}", headers=_auth_header(neha_tok)).status_code == 403
    assert client.get(f"/groups/{group_id}/members", headers=_auth_header(neha_tok)).status_code == 403


def test_admin_adds_registered_user_directly_and_group_becomes_visible(client: TestClient):
    sacha_tok, _ = _register(client, "admin@example.com", "Sacha")
    neha_tok, _ = _register(client, "friend@example.com", "Neha")

    group = client.post(
        "/groups", json={"name": "Trip Crew"}, headers=_auth_header(sacha_tok)
    ).json()
    gid = group["id"]

    # Initially Neha has no groups
    assert client.get("/groups", headers=_auth_header(neha_tok)).json() == []

    # Unregistered email -> 404
    not_found = client.post(
        f"/groups/{gid}/members",
        json={"email": "missing@example.com", "role": "member"},
        headers=_auth_header(sacha_tok),
    )
    assert not_found.status_code == 404

    # Admin adds Neha directly by email -> 201 and Trip Crew is immediately visible to Neha
    added = client.post(
        f"/groups/{gid}/members",
        json={"email": "friend@example.com", "role": "member"},
        headers=_auth_header(sacha_tok),
    )
    assert added.status_code == 201
    assert added.json()["email"] == "friend@example.com"

    neha_groups = client.get("/groups", headers=_auth_header(neha_tok)).json()
    assert len(neha_groups) == 1
    assert neha_groups[0]["id"] == gid
    assert neha_groups[0]["name"] == "Trip Crew"

    # Duplicate active add -> 409
    dup = client.post(
        f"/groups/{gid}/members",
        json={"email": "friend@example.com", "role": "member"},
        headers=_auth_header(sacha_tok),
    )
    assert dup.status_code == 409

    # Non-admin cannot add members -> 403
    forbidden = client.post(
        f"/groups/{gid}/members",
        json={"email": "admin@example.com", "role": "member"},
        headers=_auth_header(neha_tok),
    )
    assert forbidden.status_code == 403
