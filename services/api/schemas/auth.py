"""Authentication, user profile, preferences, and session Pydantic schemas."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

RetrievalMode = Literal["adaptive", "vector", "hybrid", "graph"]
CitationStyle = Literal["apa", "ieee", "mla", "bibtex"]


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=160)
    institution: str | None = Field(default=None, max_length=200)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)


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
    csrf_token: str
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
