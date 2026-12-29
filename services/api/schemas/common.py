"""Shared Pydantic v2 response models."""

from pydantic import BaseModel


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: dict[str, object] = {}
    request_id: str | None = None


class ErrorEnvelope(BaseModel):
    error: ErrorDetail


class MessageResponse(BaseModel):
    message: str


class PaginatedResponse[T](BaseModel):
    items: list[T]
    total: int
    page: int
    page_size: int
