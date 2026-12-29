"""FastAPI dependencies for authentication, CSRF verification, and audit logging."""

import json
from dataclasses import dataclass
from datetime import UTC, datetime

import jwt
from fastapi import Depends, Request
from sqlalchemy.orm import Session, joinedload

from services.api.core.config import get_settings
from services.api.core.database import get_db
from services.api.core.exceptions import AuthenticationError, AuthorizationError
from services.api.core.security import constant_time_equals, decode_access_token
from services.api.models.user import AuditLog, User, UserSession

MUTATING_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


@dataclass
class AuthContext:
    user: User
    session_id: str
    used_cookie_auth: bool


def record_audit_log(
    db: Session,
    action: str,
    user_id: str | None = None,
    resource_type: str | None = None,
    resource_id: str | None = None,
    metadata: dict[str, object] | None = None,
    ip_address: str | None = None,
) -> None:
    db.add(
        AuditLog(
            user_id=user_id,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            metadata_json=json.dumps(metadata) if metadata else None,
            ip_address=ip_address,
        )
    )


def _extract_access_token(request: Request) -> tuple[str | None, bool]:
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.lower().startswith("bearer "):
        return auth_header.split(" ", 1)[1].strip(), False

    settings = get_settings()
    cookie_token = request.cookies.get(settings.access_cookie_name)
    if cookie_token:
        return cookie_token, True
    return None, False


def _ensure_csrf(request: Request) -> None:
    settings = get_settings()
    if not settings.enforce_csrf or request.method not in MUTATING_METHODS:
        return
    cookie_csrf = request.cookies.get(settings.csrf_cookie_name)
    header_csrf = request.headers.get("X-CSRF-Token")
    if not cookie_csrf or not header_csrf or not constant_time_equals(cookie_csrf, header_csrf):
        raise AuthorizationError("Invalid or missing CSRF token.")


def get_auth_context(request: Request, db: Session = Depends(get_db)) -> AuthContext:
    token, used_cookie = _extract_access_token(request)
    if not token:
        raise AuthenticationError("Authentication required.")

    if used_cookie:
        _ensure_csrf(request)

    try:
        payload = decode_access_token(token)
    except jwt.ExpiredSignatureError as exc:
        raise AuthenticationError("Access token expired.", code="TOKEN_EXPIRED") from exc
    except jwt.InvalidTokenError as exc:
        raise AuthenticationError("Invalid access token.", code="TOKEN_INVALID") from exc

    user_id = payload.get("sub")
    session_id = payload.get("sid")
    if not isinstance(user_id, str) or not isinstance(session_id, str):
        raise AuthenticationError("Invalid token claims.")

    now = datetime.now(UTC)
    session = (
        db.query(UserSession)
        .filter(
            UserSession.id == session_id,
            UserSession.user_id == user_id,
            UserSession.revoked_at.is_(None),
        )
        .first()
    )
    if session is None:
        raise AuthenticationError("Session has been revoked.", code="SESSION_REVOKED")

    expires_at = session.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=UTC)
    if expires_at <= now:
        raise AuthenticationError("Session expired.", code="SESSION_EXPIRED")

    user = (
        db.query(User)
        .options(joinedload(User.preferences))
        .filter(User.id == user_id, User.is_active.is_(True), User.deleted_at.is_(None))
        .first()
    )
    if user is None:
        raise AuthenticationError("User account is unavailable.")

    return AuthContext(user=user, session_id=session.id, used_cookie_auth=used_cookie)


def get_current_user(auth: AuthContext = Depends(get_auth_context)) -> User:
    return auth.user


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"
