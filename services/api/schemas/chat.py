"""Pydantic schemas for grounded research chat and paper comparisons."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from services.agent_engine.grounding import CitationRecord
from services.knowledge_engine.queries import GraphPathEvidence
from services.report_engine.comparison import ComparisonMatrix

ScopeType = Literal["paper", "selected_papers", "project", "library"]


class ChatSessionCreateRequest(BaseModel):
    title: str = Field(default="New research chat", min_length=1, max_length=200)
    scope_type: ScopeType = "library"
    project_id: str | None = None
    paper_ids: list[str] = Field(default_factory=list)
    retrieval_mode_override: Literal["adaptive", "keyword", "vector", "hybrid", "graph"] | None = (
        None
    )


class ChatMessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    session_id: str
    role: str
    content_md: str
    citations: list[CitationRecord] = Field(default_factory=list)
    retrieval_strategy: str | None = None
    strategy_rationale: str | None = None
    escalated: bool = False
    graph_paths: list[GraphPathEvidence] = Field(default_factory=list)
    evidence_status: str | None = None
    generation_mode: str | None = None
    latency_ms: int | None = None
    created_at: datetime


class ChatSessionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    scope_type: str
    project_id: str | None = None
    paper_ids: list[str] = Field(default_factory=list)
    retrieval_mode_override: str | None = None
    created_at: datetime
    updated_at: datetime


class ChatSessionDetailResponse(ChatSessionResponse):
    messages: list[ChatMessageResponse] = Field(default_factory=list)


class ChatMessageSendRequest(BaseModel):
    session_id: str | None = None
    question: str = Field(min_length=2, max_length=2000)
    scope_type: ScopeType | None = None
    project_id: str | None = None
    paper_ids: list[str] | None = None
    retrieval_mode: Literal["adaptive", "keyword", "vector", "hybrid", "graph"] = "adaptive"


class ChatTurnResponse(BaseModel):
    session: ChatSessionResponse
    user_message: ChatMessageResponse
    assistant_message: ChatMessageResponse


class ComparisonCreateRequest(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    project_id: str | None = None
    paper_ids: list[str] = Field(min_length=2, max_length=6)


class ComparisonResponse(BaseModel):
    id: str
    title: str
    project_id: str | None = None
    paper_ids: list[str]
    matrix: ComparisonMatrix
    created_at: datetime
    updated_at: datetime
