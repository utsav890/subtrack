from fastapi import HTTPException
from fastapi.testclient import TestClient
from redis.exceptions import RedisError

from app.core.config import Settings
from app.core.rate_limit import RedisSlidingWindowRateLimiter


class _FakePipe:
    def __init__(self, store: dict[str, list[tuple[str, int]]]) -> None:
        self.store = store
        self.ops: list[tuple[str, tuple]] = []

    def zremrangebyscore(self, key: str, min_s: int, max_s: int):
        self.ops.append(("zremrangebyscore", (key, min_s, max_s)))
        return self

    def zcard(self, key: str):
        self.ops.append(("zcard", (key,)))
        return self

    def zadd(self, key: str, mapping: dict[str, int]):
        self.ops.append(("zadd", (key, mapping)))
        return self

    def expire(self, key: str, ttl: int):
        self.ops.append(("expire", (key, ttl)))
        return self

    def execute(self):
        out = []
        for op, args in self.ops:
            if op == "zremrangebyscore":
                key, _min_s, max_s = args
                items = self.store.get(key, [])
                kept = [(m, s) for m, s in items if s > max_s]
                self.store[key] = kept
                out.append(len(items) - len(kept))
            elif op == "zcard":
                key = args[0]
                out.append(len(self.store.get(key, [])))
            elif op == "zadd":
                key, mapping = args
                items = self.store.setdefault(key, [])
                for m, s in mapping.items():
                    items.append((m, s))
                out.append(len(mapping))
            elif op == "expire":
                out.append(True)
        return out


class _FakeRedis:
    def __init__(self) -> None:
        self.store: dict[str, list[tuple[str, int]]] = {}

    def pipeline(self, transaction: bool = True):
        return _FakePipe(self.store)

    def zrem(self, key: str, member: str):
        items = self.store.get(key, [])
        self.store[key] = [(m, s) for m, s in items if m != member]
        return 1

    def scan_iter(self, pattern: str):
        return list(self.store.keys())

    def delete(self, key: str):
        self.store.pop(key, None)


class _BrokenRedis:
    def pipeline(self, transaction: bool = True):
        raise RedisError("Connection refused")


def test_security_headers_present_on_responses(client: TestClient):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.headers["x-content-type-options"] == "nosniff"
    assert res.headers["x-frame-options"] == "DENY"
    assert res.headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert "camera=()" in res.headers["permissions-policy"]
    assert "frame-ancestors 'none'" in res.headers["content-security-policy"]


def test_redis_rate_limiter_enforces_limit_and_fails_closed_in_prod(monkeypatch):
    fake = _FakeRedis()
    limiter = RedisSlidingWindowRateLimiter(
        max_requests=2,
        window_seconds=60,
        redis_url="redis://localhost:6379/0",
        redis_client=fake,  # type: ignore[arg-type]
    )

    limiter.check("1.2.3.4:/auth/login")
    limiter.check("1.2.3.4:/auth/login")
    try:
        limiter.check("1.2.3.4:/auth/login")
        assert False, "Expected HTTPException 429"
    except HTTPException as exc:
        assert exc.status_code == 429

    # Fail-closed in production when Redis is unavailable
    broken_limiter = RedisSlidingWindowRateLimiter(
        max_requests=2,
        window_seconds=60,
        redis_url="redis://localhost:6379/0",
        redis_client=_BrokenRedis(),  # type: ignore[arg-type]
    )
    monkeypatch.setattr("app.core.rate_limit.settings.ENVIRONMENT", "production")
    try:
        broken_limiter.check("1.2.3.4:/auth/login")
        assert False, "Expected HTTPException 503"
    except HTTPException as exc:
        assert exc.status_code == 503


def test_free_demo_profile_disables_scheduled_reminders(client: TestClient, monkeypatch):
    from app.worker.celery_app import run_daily_in_app_reminders_task

    monkeypatch.setattr("app.core.config.settings.DEPLOYMENT_PROFILE", "free_demo")
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"
    assert res.json()["scheduled_reminders_enabled"] is False

    task_res = run_daily_in_app_reminders_task()
    assert task_res["disabled"] == 1
    assert task_res["sent"] == 0


def test_profile_update_and_admin_member_invitation_management(client: TestClient):
    # Register admin & member
    reg_admin = client.post(
        "/auth/register",
        json={"email": "admin2@example.com", "password": "StrongPass123!", "display_name": "Admin2"},
    ).json()
    admin_tok = reg_admin["access_token"]
    reg_mem = client.post(
        "/auth/register",
        json={"email": "mem2@example.com", "password": "StrongPass123!", "display_name": "Mem2"},
    ).json()
    mem_tok = reg_mem["access_token"]

    # Member updates own profile & preferences via PATCH /auth/me
    upd = client.patch(
        "/auth/me",
        json={
            "display_name": "Mem2 Updated",
            "phone": "+91 9876543210",
            "upi_id": "mem2@okicici",
            "in_app_reminders_enabled": False,
        },
        headers={"Authorization": f"Bearer {mem_tok}"},
    )
    assert upd.status_code == 200
    assert upd.json()["display_name"] == "Mem2 Updated"
    assert upd.json()["upi_id"] == "mem2@okicici"
    assert upd.json()["in_app_reminders_enabled"] is False

    # Admin creates group & invites member + extra invitee
    gid = client.post(
        "/groups", json={"name": "RBAC Group"}, headers={"Authorization": f"Bearer {admin_tok}"}
    ).json()["id"]
    inv1 = client.post(
        f"/groups/{gid}/invitations",
        json={"email": "mem2@example.com", "intended_role": "member"},
        headers={"Authorization": f"Bearer {admin_tok}"},
    ).json()
    client.post(
        "/invitations/accept",
        json={"token": inv1["invite_token"]},
        headers={"Authorization": f"Bearer {mem_tok}"},
    )

    inv2 = client.post(
        f"/groups/{gid}/invitations",
        json={"email": "pending@example.com", "intended_role": "viewer"},
        headers={"Authorization": f"Bearer {admin_tok}"},
    ).json()

    # Admin lists pending invitations & revokes inv2
    pending = client.get(
        f"/groups/{gid}/invitations", headers={"Authorization": f"Bearer {admin_tok}"}
    )
    assert pending.status_code == 200
    assert len(pending.json()) == 1
    assert client.delete(
        f"/groups/{gid}/invitations/{inv2['id']}",
        headers={"Authorization": f"Bearer {admin_tok}"},
    ).status_code == 204

    # Non-admin member cannot update/remove members or list/revoke invitations
    members = client.get(
        f"/groups/{gid}/members", headers={"Authorization": f"Bearer {admin_tok}"}
    ).json()
    mem_row = next(m for m in members if m["email"] == "mem2@example.com")
    assert (
        client.patch(
            f"/groups/{gid}/members/{mem_row['membership_id']}",
            json={"role": "group_admin"},
            headers={"Authorization": f"Bearer {mem_tok}"},
        ).status_code
        == 403
    )

    # Admin promotes member to group_admin, then removes member
    prom = client.patch(
        f"/groups/{gid}/members/{mem_row['membership_id']}",
        json={"role": "group_admin"},
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert prom.status_code == 200
    assert prom.json()["role"] == "group_admin"
    assert (
        client.delete(
            f"/groups/{gid}/members/{mem_row['membership_id']}",
            headers={"Authorization": f"Bearer {admin_tok}"},
        ).status_code
        == 204
    )


def test_production_settings_reject_wildcard_cors_and_dev_secrets():
    for bad_kwargs in [
        {
            "ENVIRONMENT": "production",
            "JWT_SECRET_KEY": "short",
            "CORS_ORIGINS": "https://subtrack.app",
            "DATABASE_URL": "postgresql+psycopg://u:strongpass@db:5432/subtrack",
        },
        {
            "ENVIRONMENT": "production",
            "JWT_SECRET_KEY": "x" * 40,
            "CORS_ORIGINS": "*",
            "DATABASE_URL": "postgresql+psycopg://u:strongpass@db:5432/subtrack",
        },
        {
            "ENVIRONMENT": "production",
            "JWT_SECRET_KEY": "x" * 40,
            "CORS_ORIGINS": "https://subtrack.app",
            "DATABASE_URL": "postgresql+psycopg://subtrack:subtrack_dev_password@db:5432/subtrack",
        },
    ]:
        try:
            Settings(**bad_kwargs)
            assert False, f"Expected ValueError for {bad_kwargs}"
        except ValueError:
            pass


def test_bootstrap_admin_env_creates_admin_and_group_idempotently(
    client, db_session, monkeypatch
):
    from app.core import config
    from app.main import ensure_bootstrap_admin

    monkeypatch.setattr(config.settings, "BOOTSTRAP_ADMIN_EMAIL", "owner@subtrack.app")
    monkeypatch.setattr(config.settings, "BOOTSTRAP_ADMIN_PASSWORD", "OwnerPass123!")
    monkeypatch.setattr(config.settings, "BOOTSTRAP_ADMIN_NAME", "Owner")
    monkeypatch.setattr(config.settings, "BOOTSTRAP_GROUP_NAME", "Crew")

    class _NoCloseSession:
        def __init__(self, s):
            self._s = s

        def __getattr__(self, name):
            return getattr(self._s, name)

        def close(self):
            pass

    ensure_bootstrap_admin(db_factory=lambda: _NoCloseSession(db_session))
    ensure_bootstrap_admin(db_factory=lambda: _NoCloseSession(db_session))

    login = client.post(
        "/auth/login",
        json={"email": "owner@subtrack.app", "password": "OwnerPass123!"},
    )
    assert login.status_code == 200
    tok = login.json()["access_token"]
    groups = client.get("/groups", headers={"Authorization": f"Bearer {tok}"}).json()
    assert len(groups) == 1
    assert groups[0]["name"] == "Crew"
    assert groups[0]["my_role"] == "group_admin"
