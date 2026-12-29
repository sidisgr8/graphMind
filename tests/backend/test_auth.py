"""Tests for registration, password hashing, login, CSRF, refresh rotation, and sessions."""

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from services.api.models.user import User
from tests.backend.conftest import register_user


def test_register_hashes_password_and_sets_cookies(
    client: TestClient, db_session: Session
) -> None:
    data, headers = register_user(client)
    assert data["user"]["email"] == "researcher@example.edu"
    assert data["user"]["is_email_verified"] is False
    assert "gm_access" in client.cookies
    assert "gm_csrf" in client.cookies

    db_user = db_session.query(User).filter(User.email == "researcher@example.edu").one()
    assert db_user.password_hash is not None
    assert db_user.password_hash.startswith("$argon2id$")
    assert "StrongPass!23" not in db_user.password_hash

    me = client.get("/api/v1/users/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["full_name"] == "Dr. Ada Lovelace"


def test_duplicate_email_rejected(client: TestClient) -> None:
    register_user(client)
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "researcher@example.edu",
            "password": "AnotherPassword123",
            "full_name": "Duplicate User",
        },
    )
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "EMAIL_EXISTS"


def test_email_verification_flow(client: TestClient) -> None:
    data, _ = register_user(client)
    token = data["dev_verification_token"]
    assert isinstance(token, str)

    res = client.post("/api/v1/auth/verify-email", json={"token": token})
    assert res.status_code == 200

    # Reusing the same single-use token must fail
    reuse = client.post("/api/v1/auth/verify-email", json={"token": token})
    assert reuse.status_code == 400

    me = client.get("/api/v1/users/me")
    assert me.json()["is_email_verified"] is True


def test_csrf_enforced_on_cookie_mutating_request(client: TestClient) -> None:
    register_user(client)
    res = client.post("/api/v1/projects", json={"title": "Should Fail Without CSRF"})
    assert res.status_code == 403
    assert res.json()["error"]["code"] == "FORBIDDEN"


def test_login_logout_and_refresh_rotation(client: TestClient) -> None:
    register_user(client)
    old_refresh = client.cookies.get("gm_refresh")
    assert old_refresh is not None

    refreshed = client.post("/api/v1/auth/refresh")
    assert refreshed.status_code == 200
    new_refresh = client.cookies.get("gm_refresh")
    assert new_refresh is not None
    assert new_refresh != old_refresh
    new_csrf = refreshed.json()["csrf_token"]

    logout = client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": new_csrf})
    assert logout.status_code == 200

    me = client.get("/api/v1/users/me")
    assert me.status_code == 401

    bad_login = client.post(
        "/api/v1/auth/login",
        json={"email": "researcher@example.edu", "password": "WrongPassword!"},
    )
    assert bad_login.status_code == 401

    good_login = client.post(
        "/api/v1/auth/login",
        json={"email": "researcher@example.edu", "password": "StrongPass!23"},
    )
    assert good_login.status_code == 200


def test_profile_preferences_update_and_session_list(client: TestClient) -> None:
    _, headers = register_user(client)
    updated = client.patch(
        "/api/v1/users/me",
        headers=headers,
        json={
            "institution": "MIT",
            "citation_style": "ieee",
            "default_retrieval_mode": "hybrid",
            "onboarding_completed": True,
        },
    )
    assert updated.status_code == 200
    body = updated.json()
    assert body["institution"] == "MIT"
    assert body["preferences"]["citation_style"] == "ieee"
    assert body["preferences"]["default_retrieval_mode"] == "hybrid"
    assert body["preferences"]["onboarding_completed"] is True

    sessions = client.get("/api/v1/auth/sessions")
    assert sessions.status_code == 200
    assert len(sessions.json()) == 1
    assert sessions.json()[0]["is_current"] is True


def test_account_soft_delete_revokes_access(client: TestClient) -> None:
    _, headers = register_user(client)
    deleted = client.delete("/api/v1/users/me", headers=headers)
    assert deleted.status_code == 200

    me = client.get("/api/v1/users/me")
    assert me.status_code == 401
