"""Authentication, user profile, preferences, and session Pydantic schemas."""

import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

RetrievalMode = Literal["adaptive", "vector", "hybrid", "graph"]
CitationStyle = Literal["apa", "ieee", "mla", "bibtex"]

_UPPER_RE = re.compile(r"[A-Z]")
_LOWER_RE = re.compile(r"[a-z]")
_DIGIT_RE = re.compile(r"[0-9]")
_SPECIAL_RE = re.compile(r"[^A-Za-z0-9\s]")
_COMMON_WEAK = frozenset(
    {
        "password1!",
        "password123!",
        "qwerty123!",
        "admin123!",
        "welcome1!",
        "passw0rd!",
        "letmein1!",
        "changeme1!",
        "graphmind1!",
        "abc12345!",
        "p@ssword1",
        "p@ssw0rd",
    }
)


def validate_password_strength(value: str) -> str:
    if len(value) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if len(value) > 128:
        raise ValueError("Password must be 128 characters or fewer.")
    if not _UPPER_RE.search(value):
        raise ValueError("Password must include at least one uppercase letter (A-Z).")
    if not _LOWER_RE.search(value):
        raise ValueError("Password must include at least one lowercase letter (a-z).")
    if not _DIGIT_RE.search(value):
        raise ValueError("Password must include at least one number (0-9).")
    if not _SPECIAL_RE.search(value):
        raise ValueError("Password must include at least one special character (e.g. !@#$%).")
    if value.lower() in _COMMON_WEAK:
        raise ValueError("This password is too common. Please choose a more unique password.")
    return value


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=160)
    institution: str | None = Field(default=None, max_length=200)

    @field_validator("password")
    @classmethod
    def check_password(cls, value: str) -> str:
        return validate_password_strength(value)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResendVerificationRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_new_password(cls, value: str) -> str:
        return validate_password_strength(value)


class VerifyEmailRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)


class UserPreferencesResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    default_llm_provider: str
    default_retrieval_mode: str
    citation_style: str
    onboarding_completed: bool
    theme: str


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: EmailStr
    full_name: str
    institution: str | None
    avatar_url: str | None
    role: str
    is_email_verified: bool
    created_at: datetime
    preferences: UserPreferencesResponse | None = None


class AuthResponse(BaseModel):
    user: UserResponse
    csrf_token: str | None = None
    verification_required: bool = False
    message: str | None = None
    dev_verification_token: str | None = None


class TokenRefreshResponse(BaseModel):
    csrf_token: str
    user: UserResponse


class UpdateProfileRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    institution: str | None = Field(default=None, max_length=200)
    default_llm_provider: str | None = Field(default=None, max_length=64)
    default_retrieval_mode: RetrievalMode | None = None
    citation_style: CitationStyle | None = None
    onboarding_completed: bool | None = None
    theme: Literal["light", "dark"] | None = None


class SessionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    device_info: str | None
    ip_address: str | None
    user_agent: str | None
    created_at: datetime
    expires_at: datetime
    is_current: bool = False
