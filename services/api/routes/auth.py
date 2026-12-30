"""Authentication routes: register, login, logout, refresh, verify, reset, sessions, OAuth."""

from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.orm import Session, joinedload

from services.api.core.config import get_settings
from services.api.core.database import get_db
from services.api.core.email import EmailMessage, email_sender
from services.api.core.email_check import verify_email_domain_accepts_mail
from services.api.core.exceptions import (
    AppError,
    AuthenticationError,
    ConflictError,
    NotFoundError,
)
from services.api.core.rate_limit import rate_limiter
from services.api.core.security import (
    create_access_token,
    generate_csrf_token,
    generate_opaque_token,
    hash_password,
    hash_token,
    verify_password,
)
from services.api.deps import AuthContext, client_ip, get_auth_context, record_audit_log
from services.api.models.user import User, UserPreferences, UserSession, VerificationToken
from services.api.schemas.auth import (
    AuthResponse,
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResendVerificationRequest,
    ResetPasswordRequest,
    SessionResponse,
    TokenRefreshResponse,
    UserResponse,
    VerifyEmailRequest,
)
from services.api.schemas.common import MessageResponse

router = APIRouter(prefix="/auth", tags=["auth"])


def _set_auth_cookies(
    response: Response, access_token: str, refresh_token: str, csrf_token: str
) -> None:
    settings = get_settings()
    response.set_cookie(
        key=settings.access_cookie_name,
        value=access_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        max_age=settings.access_token_expire_minutes * 60,
        path="/",
    )
    response.set_cookie(
        key=settings.refresh_cookie_name,
        value=refresh_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        max_age=settings.refresh_token_expire_days * 86400,
        path="/api/v1/auth",
    )
    response.set_cookie(
        key=settings.csrf_cookie_name,
        value=csrf_token,
        httponly=False,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        max_age=settings.refresh_token_expire_days * 86400,
        path="/",
    )


def _clear_auth_cookies(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(settings.access_cookie_name, path="/")
    response.delete_cookie(settings.refresh_cookie_name, path="/api/v1/auth")
    response.delete_cookie(settings.csrf_cookie_name, path="/")


def _issue_session(db: Session, user: User, request: Request) -> tuple[str, str, str]:
    settings = get_settings()
    refresh_raw = generate_opaque_token(32)
    refresh_expires = datetime.now(UTC) + timedelta(days=settings.refresh_token_expire_days)
    user_agent = (request.headers.get("User-Agent") or "")[:512]
    session = UserSession(
        user_id=user.id,
        refresh_token_hash=hash_token(refresh_raw),
        device_info=user_agent[:120] or "Browser",
        ip_address=client_ip(request),
        user_agent=user_agent,
        expires_at=refresh_expires,
    )
    db.add(session)
    db.flush()
    access_token, _ = create_access_token(user_id=user.id, session_id=session.id, role=user.role)
    csrf_token = generate_csrf_token()
    return access_token, refresh_raw, csrf_token


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthResponse:
    settings = get_settings()
    ip = client_ip(request)
    rate_limiter.check(f"auth:register:{ip}", settings.rate_limit_auth_per_min)

    normalized_email = payload.email.strip().lower()
    verify_email_domain_accepts_mail(normalized_email)
    existing = db.query(User).filter(User.email == normalized_email).first()
    if existing is not None:
        raise ConflictError("An account with this email already exists.", code="EMAIL_EXISTS")

    user = User(
        email=normalized_email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        institution=payload.institution.strip() if payload.institution else None,
    )
    db.add(user)
    db.flush()

    prefs = UserPreferences(user_id=user.id)
    db.add(prefs)

    verify_raw = generate_opaque_token(32)
    db.add(
        VerificationToken(
            user_id=user.id,
            token_hash=hash_token(verify_raw),
            purpose="email_verify",
            expires_at=datetime.now(UTC) + timedelta(hours=24),
        )
    )

    require_verify = settings.is_production and email_sender.is_live_delivery_configured()
    access_token: str | None = None
    refresh_raw: str | None = None
    csrf_token: str | None = None
    if not require_verify:
        access_token, refresh_raw, csrf_token = _issue_session(db, user, request)

    record_audit_log(
        db,
        action="auth.register",
        user_id=user.id,
        resource_type="user",
        resource_id=user.id,
        ip_address=ip,
    )
    db.commit()
    db.refresh(user)
    user.preferences = prefs

    verify_url = f"{settings.frontend_url.rstrip('/')}/verify-email?token={verify_raw}"
    email_sender.send(
        EmailMessage(
            to=user.email,
            subject="Verify your GraphMind email",
            body_text=(
                f"Welcome to GraphMind!\n\n"
                f"Please verify your email address to activate your account:\n{verify_url}\n\n"
                "This link expires in 24 hours."
            ),
            action_url=verify_url,
        )
    )

    if require_verify:
        return AuthResponse(
            user=UserResponse.model_validate(user),
            csrf_token=None,
            verification_required=True,
            message=(
                f"We sent a verification link to {user.email}. "
                "Confirm it from your inbox before signing in."
            ),
        )

    assert access_token and refresh_raw and csrf_token
    _set_auth_cookies(response, access_token, refresh_raw, csrf_token)
    return AuthResponse(
        user=UserResponse.model_validate(user),
        csrf_token=csrf_token,
        verification_required=False,
        dev_verification_token=verify_raw if settings.app_env in ("development", "test") else None,
    )


@router.post("/login", response_model=AuthResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthResponse:
    settings = get_settings()
    ip = client_ip(request)
    rate_limiter.check(f"auth:login:{ip}", settings.rate_limit_auth_per_min)

    normalized_email = payload.email.strip().lower()
    user = (
        db.query(User)
        .options(joinedload(User.preferences))
        .filter(User.email == normalized_email, User.deleted_at.is_(None))
        .first()
    )
    if (
        user is None
        or not user.password_hash
        or not verify_password(payload.password, user.password_hash)
    ):
        record_audit_log(
            db,
            action="auth.login_failed",
            metadata={"email": normalized_email},
            ip_address=ip,
        )
        db.commit()
        raise AuthenticationError("Invalid email or password.", code="INVALID_CREDENTIALS")

    if not user.is_active:
        raise AuthenticationError("Account is disabled.", code="ACCOUNT_DISABLED")

    if (
        settings.is_production
        and email_sender.is_live_delivery_configured()
        and not user.is_email_verified
    ):
        raise AppError(
            "EMAIL_NOT_VERIFIED",
            "Please verify your email address before signing in. "
            "Check your inbox or resend the verification link below.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    access_token, refresh_raw, csrf_token = _issue_session(db, user, request)
    record_audit_log(
        db,
        action="auth.login",
        user_id=user.id,
        resource_type="user",
        resource_id=user.id,
        ip_address=ip,
    )
    db.commit()

    _set_auth_cookies(response, access_token, refresh_raw, csrf_token)
    return AuthResponse(user=UserResponse.model_validate(user), csrf_token=csrf_token)


@router.post("/refresh", response_model=TokenRefreshResponse)
def refresh_tokens(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> TokenRefreshResponse:
    settings = get_settings()
    rate_limiter.check(f"auth:refresh:{client_ip(request)}", settings.rate_limit_auth_per_min * 2)
    refresh_raw = request.cookies.get(settings.refresh_cookie_name)
    if not refresh_raw:
        raise AuthenticationError("Refresh token missing.", code="REFRESH_MISSING")

    token_digest = hash_token(refresh_raw)
    session = (
        db.query(UserSession)
        .filter(UserSession.refresh_token_hash == token_digest)
        .first()
    )
    if session is None or session.revoked_at is not None:
        _clear_auth_cookies(response)
        raise AuthenticationError("Refresh token is invalid or revoked.", code="REFRESH_REVOKED")

    expires_at = session.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=UTC)
    if expires_at <= datetime.now(UTC):
        session.revoked_at = datetime.now(UTC)
        db.commit()
        _clear_auth_cookies(response)
        raise AuthenticationError("Refresh token expired.", code="REFRESH_EXPIRED")

    user = (
        db.query(User)
        .options(joinedload(User.preferences))
        .filter(User.id == session.user_id, User.is_active.is_(True), User.deleted_at.is_(None))
        .first()
    )
    if user is None:
        raise AuthenticationError("User unavailable.")

    # Rotate refresh token on every refresh call
    new_refresh_raw = generate_opaque_token(32)
    session.refresh_token_hash = hash_token(new_refresh_raw)
    session.expires_at = datetime.now(UTC) + timedelta(days=settings.refresh_token_expire_days)
    access_token, _ = create_access_token(user_id=user.id, session_id=session.id, role=user.role)
    csrf_token = generate_csrf_token()
    db.commit()

    _set_auth_cookies(response, access_token, new_refresh_raw, csrf_token)
    return TokenRefreshResponse(csrf_token=csrf_token, user=UserResponse.model_validate(user))


@router.post("/logout", response_model=MessageResponse)
def logout(
    response: Response,
    request: Request,
    db: Session = Depends(get_db),
    auth: AuthContext = Depends(get_auth_context),
) -> MessageResponse:
    session = db.query(UserSession).filter(UserSession.id == auth.session_id).first()
    if session is not None and session.revoked_at is None:
        session.revoked_at = datetime.now(UTC)
    record_audit_log(
        db,
        action="auth.logout",
        user_id=auth.user.id,
        resource_type="session",
        resource_id=auth.session_id,
        ip_address=client_ip(request),
    )
    db.commit()
    _clear_auth_cookies(response)
    return MessageResponse(message="Signed out successfully.")


@router.post("/verify-email", response_model=MessageResponse)
def verify_email(
    payload: VerifyEmailRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> MessageResponse:
    settings = get_settings()
    rate_limiter.check(f"auth:verify:{client_ip(request)}", settings.rate_limit_auth_per_min)
    digest = hash_token(payload.token)
    record = (
        db.query(VerificationToken)
        .filter(
            VerificationToken.token_hash == digest,
            VerificationToken.purpose == "email_verify",
            VerificationToken.used_at.is_(None),
        )
        .first()
    )
    if record is None:
        raise AppError("INVALID_TOKEN", "Verification token is invalid or already used.")

    expires_at = record.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=UTC)
    if expires_at <= datetime.now(UTC):
        raise AppError("TOKEN_EXPIRED", "Verification token has expired.")

    user = db.query(User).filter(User.id == record.user_id).first()
    if user is None:
        raise NotFoundError("Account not found.")

    now = datetime.now(UTC)
    db.query(VerificationToken).filter(
        VerificationToken.user_id == user.id,
        VerificationToken.purpose == "email_verify",
        VerificationToken.used_at.is_(None),
    ).update({"used_at": now})
    user.is_email_verified = True
    user.email_verified_at = now
    record_audit_log(
        db,
        action="auth.email_verified",
        user_id=user.id,
        resource_type="user",
        resource_id=user.id,
    )
    db.commit()
    return MessageResponse(message="Email verified successfully.")


@router.post("/resend-verification", response_model=MessageResponse)
def resend_verification(
    payload: ResendVerificationRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> MessageResponse:
    settings = get_settings()
    ip = client_ip(request)
    rate_limiter.check(f"auth:resend-verify:{ip}", settings.rate_limit_auth_per_min)

    normalized_email = payload.email.strip().lower()
    email_hash = hash_token(normalized_email)[:16]
    rate_limiter.check(f"auth:resend-email:{email_hash}", 5, window_seconds=900)

    if settings.is_production and not email_sender.is_live_delivery_configured():
        raise AppError(
            "EMAIL_NOT_CONFIGURED",
            "Verification emails are not configured on this server yet.",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    user = db.query(User).filter(User.email == normalized_email, User.deleted_at.is_(None)).first()
    if user is not None and not user.is_email_verified:
        now = datetime.now(UTC)
        db.query(VerificationToken).filter(
            VerificationToken.user_id == user.id,
            VerificationToken.purpose == "email_verify",
            VerificationToken.used_at.is_(None),
        ).update({"used_at": now})
        verify_raw = generate_opaque_token(32)
        db.add(
            VerificationToken(
                user_id=user.id,
                token_hash=hash_token(verify_raw),
                purpose="email_verify",
                expires_at=now + timedelta(hours=24),
            )
        )
        record_audit_log(
            db,
            action="auth.verification_resent",
            user_id=user.id,
            resource_type="user",
            resource_id=user.id,
            ip_address=ip,
        )
        db.commit()
        verify_url = f"{settings.frontend_url.rstrip('/')}/verify-email?token={verify_raw}"
        email_sender.send(
            EmailMessage(
                to=user.email,
                subject="Verify your GraphMind email",
                body_text=(
                    f"Click the link below to verify your GraphMind email:\n{verify_url}\n\n"
                    "This link expires in 24 hours."
                ),
                action_url=verify_url,
            )
        )

    return MessageResponse(
        message="If an unverified account matches that email, a fresh verification link was sent."
    )


@router.post("/forgot-password", response_model=MessageResponse)
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> MessageResponse:
    settings = get_settings()
    ip = client_ip(request)
    rate_limiter.check(f"auth:forgot:{ip}", settings.rate_limit_auth_per_min)

    normalized_email = payload.email.strip().lower()
    email_hash = hash_token(normalized_email)[:16]
    rate_limiter.check(f"auth:forgot-email:{email_hash}", 5, window_seconds=900)

    if settings.is_production and not email_sender.is_live_delivery_configured():
        raise AppError(
            "EMAIL_NOT_CONFIGURED",
            "Password reset emails are not configured on this server yet. "
            "Configure RESEND_API_KEY or SMTP settings on the server.",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    user = db.query(User).filter(User.email == normalized_email, User.deleted_at.is_(None)).first()
    if user is not None:
        now = datetime.now(UTC)
        # Invalidate any earlier unused reset tokens for this user
        db.query(VerificationToken).filter(
            VerificationToken.user_id == user.id,
            VerificationToken.purpose == "password_reset",
            VerificationToken.used_at.is_(None),
        ).update({"used_at": now})

        reset_raw = generate_opaque_token(32)
        db.add(
            VerificationToken(
                user_id=user.id,
                token_hash=hash_token(reset_raw),
                purpose="password_reset",
                expires_at=now + timedelta(hours=1),
            )
        )
        record_audit_log(
            db,
            action="auth.password_reset_requested",
            user_id=user.id,
            resource_type="user",
            resource_id=user.id,
            ip_address=ip,
        )
        db.commit()
        reset_url = f"{settings.frontend_url.rstrip('/')}/reset-password?token={reset_raw}"
        email_sender.send(
            EmailMessage(
                to=user.email,
                subject="Reset your GraphMind password",
                body_text=(
                    f"We received a request to reset your GraphMind password.\n\n"
                    f"Reset password at: {reset_url}\n\n"
                    "This link expires in 1 hour and can only be used once."
                ),
                action_url=reset_url,
            )
        )

    # Constant non-enumerating response regardless of account existence
    return MessageResponse(
        message="If an account matches that email, a password reset link has been sent."
    )


@router.post("/reset-password", response_model=MessageResponse)
def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> MessageResponse:
    settings = get_settings()
    rate_limiter.check(f"auth:reset:{client_ip(request)}", settings.rate_limit_auth_per_min)
    digest = hash_token(payload.token)
    record = (
        db.query(VerificationToken)
        .filter(
            VerificationToken.token_hash == digest,
            VerificationToken.purpose == "password_reset",
            VerificationToken.used_at.is_(None),
        )
        .first()
    )
    if record is None:
        raise AppError("INVALID_TOKEN", "Password reset token is invalid or already used.")

    expires_at = record.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=UTC)
    if expires_at <= datetime.now(UTC):
        raise AppError("TOKEN_EXPIRED", "Password reset token has expired.")

    user = db.query(User).filter(User.id == record.user_id).first()
    if user is None:
        raise NotFoundError("Account not found.")

    now = datetime.now(UTC)
    user.password_hash = hash_password(payload.new_password)
    # Invalidate ALL unused reset tokens for this account
    db.query(VerificationToken).filter(
        VerificationToken.user_id == user.id,
        VerificationToken.purpose == "password_reset",
        VerificationToken.used_at.is_(None),
    ).update({"used_at": now})
    # Revoke all active sessions after password reset
    db.query(UserSession).filter(
        UserSession.user_id == user.id, UserSession.revoked_at.is_(None)
    ).update({"revoked_at": now})
    record_audit_log(
        db,
        action="auth.password_reset_completed",
        user_id=user.id,
        resource_type="user",
        resource_id=user.id,
        ip_address=client_ip(request),
    )
    db.commit()
    return MessageResponse(message="Password updated. Please sign in with your new password.")


@router.get("/sessions", response_model=list[SessionResponse])
def list_sessions(
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> list[SessionResponse]:
    now = datetime.now(UTC)
    sessions = (
        db.query(UserSession)
        .filter(
            UserSession.user_id == auth.user.id,
            UserSession.revoked_at.is_(None),
        )
        .order_by(UserSession.created_at.desc())
        .all()
    )
    result: list[SessionResponse] = []
    for s in sessions:
        exp = s.expires_at if s.expires_at.tzinfo else s.expires_at.replace(tzinfo=UTC)
        if exp <= now:
            continue
        item = SessionResponse.model_validate(s)
        item.is_current = s.id == auth.session_id
        result.append(item)
    return result


@router.delete("/sessions/{session_id}", response_model=MessageResponse)
def revoke_session(
    session_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> MessageResponse:
    session = (
        db.query(UserSession)
        .filter(
            UserSession.id == session_id,
            UserSession.user_id == auth.user.id,
            UserSession.revoked_at.is_(None),
        )
        .first()
    )
    if session is None:
        raise NotFoundError("Active session not found.")
    session.revoked_at = datetime.now(UTC)
    record_audit_log(
        db,
        action="auth.session_revoked",
        user_id=auth.user.id,
        resource_type="session",
        resource_id=session_id,
    )
    db.commit()
    return MessageResponse(message="Session revoked.")


@router.get("/oauth/{provider}/start")
def oauth_start(provider: str) -> dict[str, object]:
    settings = get_settings()
    if provider not in {"google", "microsoft"}:
        raise AppError("UNSUPPORTED_PROVIDER", f"OAuth provider '{provider}' is not supported.")
    configured = bool(
        (provider == "google" and settings.google_client_id)
        or (provider == "microsoft" and settings.microsoft_client_id)
    )
    if not configured:
        raise AppError(
            "OAUTH_NOT_CONFIGURED",
            f"{provider.title()} OAuth is not configured in this environment. "
            "Set client credentials in .env.",
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
        )
    return {"provider": provider, "status": "configured"}
