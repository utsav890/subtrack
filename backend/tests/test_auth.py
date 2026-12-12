from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import generate_opaque_token, hash_token
from app.models.token import ActionToken, TokenPurpose
from app.models.user import User

CSRF_HEADER = {"X-Requested-With": "XMLHttpRequest"}


def register_user(
    client: TestClient,
    email: str,
    password: str = "StrongPass123!",
    name: str = "Test User",
):
    return client.post(
        "/auth/register",
        json={"email": email, "password": password, "display_name": name},
    )


def test_register_login_me_refresh_and_logout_cookie_only(client: TestClient):
    # Canonicalization on register + no refresh_token in JSON
    res = register_user(client, "  Sacha@Example.COM ", "StrongPass123!", "Sacha")
    assert res.status_code == 201, res.text
    data = res.json()
    assert data["user"]["email"] == "sacha@example.com"
    assert "password_hash" not in data["user"]
    assert "refresh_token" not in data
    assert "subtrack_refresh_token" in res.cookies
    initial_cookie = res.cookies.get("subtrack_refresh_token")
    access_token = data["access_token"]

    # Duplicate email rejected
    dup = register_user(client, "sacha@example.com", "StrongPass123!", "Sacha 2")
    assert dup.status_code == 409

    # Protected /auth/me works with access token and fails without
    unauth = client.get("/auth/me")
    assert unauth.status_code == 401

    me = client.get("/auth/me", headers={"Authorization": f"Bearer {access_token}"})
    assert me.status_code == 200
    assert me.json()["email"] == "sacha@example.com"

    # Login must also omit refresh_token from JSON and set HttpOnly cookie
    login_res = client.post(
        "/auth/login",
        json={"email": "sacha@example.com", "password": "StrongPass123!"},
    )
    assert login_res.status_code == 200
    assert "refresh_token" not in login_res.json()
    login_cookie = login_res.cookies.get("subtrack_refresh_token")
    assert login_cookie and login_cookie != initial_cookie

    # Refresh rotates cookie via cookie jar and omits refresh_token from JSON
    ref = client.post("/auth/refresh", headers=CSRF_HEADER)
    assert ref.status_code == 200
    assert "refresh_token" not in ref.json()
    rotated_cookie = ref.cookies.get("subtrack_refresh_token")
    assert rotated_cookie and rotated_cookie != login_cookie

    # Replaying the old (pre-rotation) cookie must fail with 401
    client.cookies.set("subtrack_refresh_token", login_cookie)
    reused = client.post("/auth/refresh", headers=CSRF_HEADER)
    assert reused.status_code == 401

    # Restore valid rotated cookie, logout revokes it and clears cookie
    client.cookies.set("subtrack_refresh_token", rotated_cookie)
    out = client.post("/auth/logout", headers=CSRF_HEADER)
    assert out.status_code == 200

    # Replaying rotated cookie after logout must fail with 401
    client.cookies.set("subtrack_refresh_token", rotated_cookie)
    after_logout = client.post("/auth/refresh", headers=CSRF_HEADER)
    assert after_logout.status_code == 401


def test_login_prevents_user_enumeration(client: TestClient):
    register_user(client, "arjun@example.com", "CorrectPass123!", "Arjun")

    missing = client.post("/auth/login", json={"email": "nobody@example.com", "password": "x"})
    wrong_pw = client.post("/auth/login", json={"email": "arjun@example.com", "password": "wrong"})

    assert missing.status_code == 401
    assert wrong_pw.status_code == 401
    assert missing.json()["detail"] == wrong_pw.json()["detail"]


def test_forgot_password_prevents_enumeration_and_reset_revokes_sessions(
    client: TestClient, db_session: Session
):
    reg = register_user(client, "priya@example.com", "OldPass123!", "Priya")
    cookie_before_reset = reg.cookies.get("subtrack_refresh_token")
    user_id = reg.json()["user"]["id"]

    # Identical response for existing and non-existing email
    r1 = client.post("/auth/forgot-password", json={"email": "priya@example.com"})
    r2 = client.post("/auth/forgot-password", json={"email": "ghost@example.com"})
    assert r1.status_code == 200 and r2.status_code == 200
    assert r1.json() == r2.json()

    # Create a known reset token in DB (as email delivery is deferred)
    raw_reset = generate_opaque_token(32)
    db_session.add(
        ActionToken(
            user_id=user_id,
            purpose=TokenPurpose.password_reset,
            token_hash=hash_token(raw_reset),
            expires_at=datetime.now(timezone.utc) + timedelta(minutes=15),
        )
    )
    db_session.commit()

    reset_res = client.post(
        "/auth/reset-password",
        json={"token": raw_reset, "new_password": "NewStrongPass123!"},
    )
    assert reset_res.status_code == 200

    # Prior refresh cookie must be revoked after password reset
    assert cookie_before_reset is not None
    client.cookies.set("subtrack_refresh_token", cookie_before_reset)
    ref = client.post("/auth/refresh", headers=CSRF_HEADER)
    assert ref.status_code == 401

    # Old password fails, new password works
    assert (
        client.post(
            "/auth/login", json={"email": "priya@example.com", "password": "OldPass123!"}
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/auth/login", json={"email": "priya@example.com", "password": "NewStrongPass123!"}
        ).status_code
        == 200
    )


def test_verify_email_flow(client: TestClient, db_session: Session):
    reg = register_user(client, "rahul@example.com", "StrongPass123!", "Rahul")
    user_id = reg.json()["user"]["id"]
    assert reg.json()["user"]["verified_at"] is None

    raw_verify = generate_opaque_token(32)
    db_session.add(
        ActionToken(
            user_id=user_id,
            purpose=TokenPurpose.email_verification,
            token_hash=hash_token(raw_verify),
            expires_at=datetime.now(timezone.utc) + timedelta(hours=1),
        )
    )
    db_session.commit()

    res = client.post("/auth/verify-email", json={"token": raw_verify})
    assert res.status_code == 200

    user = db_session.get(User, user_id)
    assert user is not None and user.verified_at is not None


def test_cookie_refresh_requires_csrf_header_and_rotates_cookie(client: TestClient):
    res = register_user(client, "cookieuser@example.com", "StrongPass123!", "Cookie User")
    assert res.status_code == 201
    assert "subtrack_refresh_token" in res.cookies
    assert "refresh_token" not in res.json()

    # Cookie-based refresh without CSRF header must be rejected (403)
    no_csrf = client.post("/auth/refresh")
    assert no_csrf.status_code == 403

    # Cookie-based refresh with X-Requested-With succeeds and rotates cookie
    with_csrf = client.post("/auth/refresh", headers=CSRF_HEADER)
    assert with_csrf.status_code == 200
    assert with_csrf.json()["access_token"]
    assert "refresh_token" not in with_csrf.json()


def test_blank_display_name_rejected(client: TestClient):
    res = register_user(client, "blank@example.com", "StrongPass123!", "   ")
    assert res.status_code == 422


def test_production_config_rejects_unsafe_defaults_and_seed_refuses_prod():
    import pytest
    from app import seed
    from app.core.config import Settings

    with pytest.raises(ValueError, match="JWT_SECRET_KEY"):
        Settings(ENVIRONMENT="production")

    with pytest.raises(ValueError, match="CORS_ORIGINS"):
        Settings(
            ENVIRONMENT="production",
            JWT_SECRET_KEY="a" * 40,
            CORS_ORIGINS="*",
            DATABASE_URL="postgresql+psycopg://prod:strongpass@db:5432/subtrack",
        )

    with pytest.raises(ValueError, match="DATABASE_URL"):
        Settings(
            ENVIRONMENT="production",
            JWT_SECRET_KEY="a" * 40,
            CORS_ORIGINS="https://app.subtrack.in",
        )

    orig_env = seed.settings.ENVIRONMENT
    try:
        seed.settings.ENVIRONMENT = "production"
        with pytest.raises(RuntimeError, match="production"):
            seed.main()
    finally:
        seed.settings.ENVIRONMENT = orig_env
