from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog
from app.models.billing import BillingObligation, ObligationStatus
from app.models.group import GroupMembership, GroupRole, MembershipStatus
from app.models.reminder import Notification, ReminderDelivery
from app.services.reminder_service import run_scheduled_reminders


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


def _setup_group_with_obligations(client: TestClient, db_session: Session):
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

    return {
        "gid": gid,
        "admin_tok": admin_tok,
        "neha_tok": neha_tok,
        "neha_id": neha_id,
        "arjun_tok": arjun_tok,
        "arjun_id": arjun_id,
        "viewer_tok": viewer_tok,
        "outsider_tok": outsider_tok,
        "neha_ob_id": neha_ob_id,
        "arjun_ob_id": arjun_ob_id,
    }


def test_default_schedule_points_overdue_recurrence_and_idempotency(
    client: TestClient, db_session: Session
):
    ctx = _setup_group_with_obligations(client, db_session)
    gid = ctx["gid"]

    # Due date is 2026-12-15. Default schedule: -5 (Dec 10), -2 (Dec 13), 0 (Dec 15), +2 (Dec 17), +4 (Dec 19)
    expectations = [
        (date(2026, 12, 9), 0),   # -6: no
        (date(2026, 12, 10), 2),  # -5: yes (Neha + Arjun)
        (date(2026, 12, 11), 0),  # -4: no
        (date(2026, 12, 13), 2),  # -2: yes
        (date(2026, 12, 14), 0),  # -1: no
        (date(2026, 12, 15), 2),  # 0 (due): yes
        (date(2026, 12, 16), 0),  # +1 overdue: no
        (date(2026, 12, 17), 2),  # +2 overdue: yes
        (date(2026, 12, 18), 0),  # +3 overdue: no
        (date(2026, 12, 19), 2),  # +4 overdue: yes
    ]

    for eval_date, expected_sent in expectations:
        res = run_scheduled_reminders(db_session, today_ist=eval_date)
        assert res["sent"] == expected_sent, f"Failed for {eval_date}: {res}"

        # Retrying same IST date must be idempotent (0 sent)
        retry = run_scheduled_reminders(db_session, today_ist=eval_date)
        assert retry["sent"] == 0

    total_deliveries = db_session.query(ReminderDelivery).filter(ReminderDelivery.group_id == gid).count()
    assert total_deliveries == 10


def test_ist_timezone_boundary_and_suppression_rules(
    client: TestClient, db_session: Session, monkeypatch
):
    ctx = _setup_group_with_obligations(client, db_session)
    gid = ctx["gid"]

    # 2026-12-09 18:45 UTC is 2026-12-10 00:15 IST (-5 days before 2026-12-15!)
    from app.services import billing_service

    frozen_ist_date = datetime(2026, 12, 9, 18, 45, tzinfo=timezone.utc).astimezone(
        ZoneInfo("Asia/Kolkata")
    ).date()
    assert frozen_ist_date == date(2026, 12, 10)
    monkeypatch.setattr(billing_service, "today_in_business_tz", lambda: frozen_ist_date)

    # Neha submits a manual UPI payment -> pending_verification MUST suppress her scheduled reminder
    sub = client.post(
        f"/groups/{gid}/billing-obligations/{ctx['neha_ob_id']}/submissions",
        json={"upi_reference": "UTR123"},
        headers=_auth(ctx["neha_tok"]),
    )
    assert sub.status_code == 201

    # Waive Arjun's obligation -> waived MUST suppress his reminder too
    client.post(
        f"/groups/{gid}/billing-obligations/{ctx['arjun_ob_id']}/waive",
        json={"reason": "Settled offline"},
        headers=_auth(ctx["admin_tok"]),
    )

    res = run_scheduled_reminders(db_session, today_ist=frozen_ist_date)
    assert res["sent"] == 0
    assert res["suppressed"] == 1  # Neha suppressed for pending_verification; Arjun waived

    # Also test paid and cancelled suppression
    neha_ob = db_session.get(BillingObligation, ctx["neha_ob_id"])
    assert neha_ob is not None
    neha_ob.status = ObligationStatus.paid
    db_session.commit()
    assert run_scheduled_reminders(db_session, today_ist=date(2026, 12, 13))["sent"] == 0

    neha_ob.status = ObligationStatus.cancelled
    db_session.commit()
    assert run_scheduled_reminders(db_session, today_ist=date(2026, 12, 15))["sent"] == 0


def test_celery_task_runs_without_external_broker(
    client: TestClient, db_session: Session, monkeypatch
):
    ctx = _setup_group_with_obligations(client, db_session)

    from app.worker import celery_app as worker_mod

    # Point worker's SessionLocal to our test db_session (prevent closing fixture session)
    class _NoCloseSession:
        def __init__(self, s: Session):
            self._s = s

        def __getattr__(self, name):
            return getattr(self._s, name)

        def close(self):
            pass

    monkeypatch.setattr(worker_mod, "SessionLocal", lambda: _NoCloseSession(db_session))
    monkeypatch.setattr(worker_mod, "run_scheduled_reminders", lambda db: run_scheduled_reminders(db, today_ist=date(2026, 12, 10)))

    result = worker_mod.run_daily_in_app_reminders_task.apply().get()
    assert result["sent"] == 2
    assert db_session.query(Notification).filter(Notification.group_id == ctx["gid"]).count() == 2


def test_admin_manual_send_settings_member_privacy_and_read_state(
    client: TestClient, db_session: Session
):
    ctx = _setup_group_with_obligations(client, db_session)
    gid = ctx["gid"]

    # Non-admins cannot update reminder settings or send manual reminders
    for tok in (ctx["neha_tok"], ctx["viewer_tok"], ctx["outsider_tok"]):
        assert (
            client.put(
                f"/groups/{gid}/reminder-settings",
                json={"enabled": False, "before_due_days": [3], "on_due_date": True, "overdue_interval_days": 1},
                headers=_auth(tok),
            ).status_code
            == 403
        )
        assert (
            client.post(
                f"/groups/{gid}/reminders/send",
                json={
                    "obligation_ids": [ctx["neha_ob_id"]],
                    "idempotency_key": "manual-key-0001",
                },
                headers=_auth(tok),
            ).status_code
            == 403
        )

    # Missing or too-short idempotency_key rejected (422)
    assert (
        client.post(
            f"/groups/{gid}/reminders/send",
            json={"obligation_ids": [ctx["neha_ob_id"]], "idempotency_key": "short"},
            headers=_auth(ctx["admin_tok"]),
        ).status_code
        == 422
    )

    # Admin updates schedule
    upd = client.put(
        f"/groups/{gid}/reminder-settings",
        json={"enabled": True, "before_due_days": [7, 3, 1], "on_due_date": True, "overdue_interval_days": 3},
        headers=_auth(ctx["admin_tok"]),
    )
    assert upd.status_code == 200
    assert upd.json()["before_due_days"] == [7, 3, 1]

    # Admin sends manual in-app reminder for Neha & Arjun with client idempotency_key
    send_res = client.post(
        f"/groups/{gid}/reminders/send",
        json={
            "obligation_ids": [ctx["neha_ob_id"], ctx["arjun_ob_id"]],
            "idempotency_key": "batch-key-1111-aaaa",
        },
        headers=_auth(ctx["admin_tok"]),
    )
    assert send_res.status_code == 200
    assert send_res.json()["sent_count"] == 2
    assert send_res.json()["idempotent_replay"] is False

    # Retrying the exact same idempotency_key returns original result & creates NO duplicates
    retry_res = client.post(
        f"/groups/{gid}/reminders/send",
        json={
            "obligation_ids": [ctx["neha_ob_id"], ctx["arjun_ob_id"]],
            "idempotency_key": "batch-key-1111-aaaa",
        },
        headers=_auth(ctx["admin_tok"]),
    )
    assert retry_res.status_code == 200
    assert retry_res.json()["idempotent_replay"] is True
    assert retry_res.json()["sent_count"] == 2
    assert [d["id"] for d in retry_res.json()["deliveries"]] == [
        d["id"] for d in send_res.json()["deliveries"]
    ]
    assert (
        db_session.query(AuditLog)
        .filter(AuditLog.group_id == gid, AuditLog.action == "reminder.in_app.manual_send")
        .count()
        == 1
    )

    # History shows 2 in_app deliveries
    hist = client.get(f"/groups/{gid}/reminder-history", headers=_auth(ctx["admin_tok"]))
    assert hist.status_code == 200
    assert len(hist.json()) == 2
    assert all(d["channel"] == "in_app" for d in hist.json())

    # Viewer cannot read notifications
    assert client.get(f"/groups/{gid}/my-notifications", headers=_auth(ctx["viewer_tok"])).status_code == 403

    # Neha sees only her 1 unread notification, cannot mark Arjun's notification
    neha_notifs = client.get(f"/groups/{gid}/my-notifications", headers=_auth(ctx["neha_tok"])).json()
    assert neha_notifs["unread_count"] == 1
    neha_notif_id = neha_notifs["notifications"][0]["id"]

    arjun_notifs = client.get(f"/groups/{gid}/my-notifications", headers=_auth(ctx["arjun_tok"])).json()
    arjun_notif_id = arjun_notifs["notifications"][0]["id"]

    assert (
        client.post(
            f"/groups/{gid}/my-notifications/{arjun_notif_id}/read",
            headers=_auth(ctx["neha_tok"]),
        ).status_code
        == 403
    )

    # Cross-group denial
    g2 = client.post("/groups", json={"name": "Other"}, headers=_auth(ctx["outsider_tok"])).json()
    assert (
        client.post(
            f"/groups/{g2['id']}/my-notifications/{neha_notif_id}/read",
            headers=_auth(ctx["outsider_tok"]),
        ).status_code
        == 404
    )

    # Neha marks her notification read -> unread_count becomes 0
    read_res = client.post(
        f"/groups/{gid}/my-notifications/{neha_notif_id}/read",
        headers=_auth(ctx["neha_tok"]),
    )
    assert read_res.status_code == 200
    assert read_res.json()["read_at"] is not None

    after = client.get(f"/groups/{gid}/my-notifications", headers=_auth(ctx["neha_tok"])).json()
    assert after["unread_count"] == 0

    actions = {
        row.action
        for row in db_session.query(AuditLog).filter(AuditLog.group_id == gid).all()
    }
    assert {"group.reminder_settings.update", "reminder.in_app.manual_send"}.issubset(actions)

    # Deliberate later resend with a NEW idempotency_key creates a new notification & audit log
    resend_res = client.post(
        f"/groups/{gid}/reminders/send",
        json={
            "obligation_ids": [ctx["neha_ob_id"]],
            "idempotency_key": "manual-key-2222-bbbb",
        },
        headers=_auth(ctx["admin_tok"]),
    )
    assert resend_res.status_code == 200
    assert resend_res.json()["idempotent_replay"] is False
    assert resend_res.json()["sent_count"] == 1
    assert (
        db_session.query(AuditLog)
        .filter(AuditLog.group_id == gid, AuditLog.action == "reminder.in_app.manual_send")
        .count()
        == 2
    )

    # DB uniqueness constraint rejects duplicate (group_id, idempotency_key) in manual_reminder_requests
    import pytest
    from sqlalchemy.exc import IntegrityError
    from app.models.reminder import ManualReminderRequest

    db_session.add(
        ManualReminderRequest(
            group_id=gid,
            idempotency_key="manual-key-2222-bbbb",
            requested_by=ctx["neha_id"],
            obligation_ids=[ctx["neha_ob_id"]],
            sent_count=1,
            skipped_count=0,
            delivery_ids=[],
        )
    )
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()
