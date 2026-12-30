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
            "password": "AnotherPassword!123",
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


def test_security_headers_validation_redaction_and_csv_sanitization(client: TestClient) -> None:
    from services.api.core.email import _clean_header, _redact_tokens
    from services.report_engine.exporters import export_csv

    # Hardened security headers present on API responses
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    assert res.headers["X-Content-Type-Options"] == "nosniff"
    assert res.headers["X-Frame-Options"] == "DENY"
    assert "default-src 'self'" in res.headers["Content-Security-Policy"]
    assert res.headers["Permissions-Policy"] == "camera=(), microphone=(), geolocation=()"
    assert res.headers["Cross-Origin-Opener-Policy"] == "same-origin"

    # Validation error bodies must NOT echo raw submitted password/token inputs
    bad = client.post(
        "/api/v1/auth/register",
        json={"email": "not-an-email", "password": "SuperSecretPassword!99", "full_name": "A"},
    )
    assert bad.status_code == 422
    assert "SuperSecretPassword!99" not in bad.text

    # Email token redaction & CRLF header injection protection
    assert "secret123" not in _redact_tokens("https://app.test/reset-password?token=secret123")
    assert "[REDACTED]" in _redact_tokens("https://app.test/reset-password?token=secret123")
    assert "\r" not in _clean_header("Subject\r\nBcc: evil@attacker.com")
    assert "\n" not in _clean_header("Subject\nBcc: evil@attacker.com")

    # CSV formula injection neutralization
    csv_bytes = export_csv(
        {"items": [{"title": "=CMD|' /C calc'!A0", "note": "+1+1"}]}
    )
    csv_text = csv_bytes.decode("utf-8")
    assert "'=CMD" in csv_text
    assert "'+1+1" in csv_text


def test_forgot_and_reset_password_invalidates_old_tokens(client: TestClient) -> None:
    from unittest.mock import patch

    from services.api.core.email import EmailMessage

    register_user(client, email="reset.sec@example.edu", full_name="Reset Sec")
    sent_messages: list[EmailMessage] = []

    def capture_send(msg: EmailMessage) -> bool:
        sent_messages.append(msg)
        return True

    with patch("services.api.routes.auth.email_sender.send", side_effect=capture_send):
        r1 = client.post("/api/v1/auth/forgot-password", json={"email": "reset.sec@example.edu"})
        assert r1.status_code == 200
        r2 = client.post("/api/v1/auth/forgot-password", json={"email": "reset.sec@example.edu"})
        assert r2.status_code == 200

    assert len(sent_messages) == 2
    old_token = (sent_messages[0].action_url or "").split("token=")[-1]
    new_token = (sent_messages[1].action_url or "").split("token=")[-1]
    assert old_token and new_token and old_token != new_token

    # Earlier reset token must be rejected once a newer reset link is requested
    old_res = client.post(
        "/api/v1/auth/reset-password",
        json={"token": old_token, "new_password": "NewStrongPassword!99"},
    )
    assert old_res.status_code == 400

    # Latest token works and revokes existing session
    new_res = client.post(
        "/api/v1/auth/reset-password",
        json={"token": new_token, "new_password": "NewStrongPassword!99"},
    )
    assert new_res.status_code == 200
    assert client.get("/api/v1/users/me").status_code == 401

    # Re-login with new password succeeds
    relogin = client.post(
        "/api/v1/auth/login",
        json={"email": "reset.sec@example.edu", "password": "NewStrongPassword!99"},
    )
    assert relogin.status_code == 200


def test_password_policy_disposable_email_and_mandatory_verification(client: TestClient) -> None:
    from unittest.mock import patch

    from services.api.core.config import get_settings
    from services.api.core.email import EmailMessage

    # Weak passwords rejected (missing special char, missing uppercase, common weak)
    for weak in ("alllowercase1!", "NoSpecialChar123", "NoDigitsHere!!", "Password1!"):
        r = client.post(
            "/api/v1/auth/register",
            json={"email": "policy.check@example.edu", "password": weak, "full_name": "Test User"},
        )
        assert r.status_code == 422, f"Expected 422 for weak password: {weak}"

    # Disposable email blocked immediately
    disp = client.post(
        "/api/v1/auth/register",
        json={
            "email": "fake@mailinator.com",
            "password": "StrongPassword!42",
            "full_name": "Fake User",
        },
    )
    assert disp.status_code == 400
    assert disp.json()["error"]["code"] == "DISPOSABLE_EMAIL_BLOCKED"

    # Simulate production + live SMTP email delivery: register must NOT auto-login
    settings = get_settings()
    sent_emails: list[EmailMessage] = []

    with (
        patch.object(settings, "app_env", "production"),
        patch(
            "services.api.routes.auth.email_sender.is_live_delivery_configured", return_value=True
        ),
        patch(
            "services.api.routes.auth.email_sender.send",
            side_effect=lambda m: (sent_emails.append(m), True)[1],
        ),
        patch("services.api.routes.auth.verify_email_domain_accepts_mail"),
    ):
        reg = client.post(
            "/api/v1/auth/register",
            json={
                "email": "real.user@gmail.com",
                "password": "RealStrongPassword!42",
                "full_name": "Real User",
            },
        )
        assert reg.status_code == 201
        assert reg.json()["verification_required"] is True
        assert reg.json()["csrf_token"] is None
        assert len(sent_emails) == 1

        # Login before clicking email link MUST be blocked with 403
        blocked = client.post(
            "/api/v1/auth/login",
            json={"email": "real.user@gmail.com", "password": "RealStrongPassword!42"},
        )
        assert blocked.status_code == 403
        assert blocked.json()["error"]["code"] == "EMAIL_NOT_VERIFIED"

        # Verify via emailed token
        verify_token = (sent_emails[0].action_url or "").split("token=")[-1]
        ver = client.post("/api/v1/auth/verify-email", json={"token": verify_token})
        assert ver.status_code == 200

        # Login now succeeds!
        ok_login = client.post(
            "/api/v1/auth/login",
            json={"email": "real.user@gmail.com", "password": "RealStrongPassword!42"},
        )
        assert ok_login.status_code == 200
        assert ok_login.json()["csrf_token"]


def test_google_oauth_start_state_check_and_callback_signin(client: TestClient) -> None:
    from unittest.mock import MagicMock, patch

    from services.api.core.config import get_settings

    settings = get_settings()
    with (
        patch.object(settings, "google_client_id", "test-google-client-id"),
        patch.object(settings, "google_client_secret", "test-google-client-secret"),
        patch.object(settings, "frontend_url", "https://graphmind.test"),
    ):
        prov = client.get("/api/v1/auth/oauth/providers")
        assert prov.status_code == 200
        assert prov.json()["google"] is True

        start = client.get("/api/v1/auth/oauth/google/start", follow_redirects=False)
        assert start.status_code == 302
        loc = start.headers["location"]
        assert "accounts.google.com/o/oauth2/v2/auth" in loc
        state = loc.split("state=")[1].split("&")[0]
        assert state

        # Invalid CSRF state must be rejected and clear the state cookie immediately
        bad_cb = client.get(
            "/api/v1/auth/oauth/google/callback?code=fake&state=wrong-state",
            follow_redirects=False,
        )
        assert bad_cb.status_code == 302
        assert "error=oauth_state_invalid" in bad_cb.headers["location"]

        # Start a fresh OAuth attempt for the valid callback flow
        start2 = client.get("/api/v1/auth/oauth/google/start", follow_redirects=False)
        assert start2.status_code == 302
        state = start2.headers["location"].split("state=")[1].split("&")[0]

        # Valid callback exchanges code + verified profile and issues session cookies
        token_resp = MagicMock(status_code=200)
        token_resp.json.return_value = {"access_token": "g-tok"}
        info_resp = MagicMock(status_code=200)
        info_resp.json.return_value = {
            "sub": "google-sub-12345",
            "email": "scholar.oauth@gmail.com",
            "email_verified": True,
            "name": "Ada Google",
            "picture": "https://lh3.googleusercontent.com/avatar.png",
        }

        with (
            patch("services.api.routes.auth.httpx.post", return_value=token_resp),
            patch("services.api.routes.auth.httpx.get", return_value=info_resp),
        ):
            good_cb = client.get(
                f"/api/v1/auth/oauth/google/callback?code=good-code&state={state}",
                follow_redirects=False,
            )
            assert good_cb.status_code == 302
            assert good_cb.headers["location"].endswith("/onboarding")

        me = client.get("/api/v1/users/me")
        assert me.status_code == 200
        assert me.json()["email"] == "scholar.oauth@gmail.com"
        assert me.json()["is_email_verified"] is True
