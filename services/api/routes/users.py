"""User profile, preferences, and account deletion endpoints."""

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.orm import Session

from services.api.core.database import get_db
from services.api.deps import AuthContext, client_ip, get_auth_context, record_audit_log
from services.api.models.user import UserPreferences, UserSession
from services.api.routes.auth import _clear_auth_cookies
from services.api.schemas.auth import UpdateProfileRequest, UserResponse
from services.api.schemas.common import MessageResponse

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/me", response_model=UserResponse)
def get_me(auth: AuthContext = Depends(get_auth_context)) -> UserResponse:
    return UserResponse.model_validate(auth.user)


@router.patch("/me", response_model=UserResponse)
def update_me(
    payload: UpdateProfileRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> UserResponse:
    user = auth.user
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.institution is not None:
        user.institution = payload.institution.strip() or None

    prefs = user.preferences
    if prefs is None:
        prefs = UserPreferences(user_id=user.id)
        db.add(prefs)
        user.preferences = prefs

    if payload.default_llm_provider is not None:
        prefs.default_llm_provider = payload.default_llm_provider
    if payload.default_retrieval_mode is not None:
        prefs.default_retrieval_mode = payload.default_retrieval_mode
    if payload.citation_style is not None:
        prefs.citation_style = payload.citation_style
    if payload.onboarding_completed is not None:
        prefs.onboarding_completed = payload.onboarding_completed
    if payload.theme is not None:
        prefs.theme = payload.theme

    record_audit_log(
        db,
        action="user.profile_updated",
        user_id=user.id,
        resource_type="user",
        resource_id=user.id,
    )
    db.commit()
    db.refresh(user)
    return UserResponse.model_validate(user)


@router.delete("/me", response_model=MessageResponse)
def delete_me(
    request: Request,
    response: Response,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> MessageResponse:
    now = datetime.now(UTC)
    user = auth.user
    user.is_active = False
    user.deleted_at = now
    db.query(UserSession).filter(
        UserSession.user_id == user.id, UserSession.revoked_at.is_(None)
    ).update({"revoked_at": now})
    record_audit_log(
        db,
        action="user.account_deleted",
        user_id=user.id,
        resource_type="user",
        resource_id=user.id,
        ip_address=client_ip(request),
    )
    db.commit()
    _clear_auth_cookies(response)
    return MessageResponse(message="Your account has been scheduled for deletion and signed out.")
