"""Pydantic schemas for paper discovery, import, and research library endpoints."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from services.retrieval_engine.discovery.models import DiscoveredPaper, ProviderName

ReadingStatus = Literal["unread", "reading", "reviewed"]


class ImportPaperItem(DiscoveredPaper):
    pass


class DiscoveryImportRequest(BaseModel):
    project_id: str | None = None
    papers: list[ImportPaperItem] = Field(min_length=1, max_length=50)
    import_source: str | None = None


class PaperAuthorResponse(BaseModel):
    author_name: str
    author_order: int
    orcid: str | None = None
    affiliation: str | None = None


class StoredPaperResponse(BaseModel):
    id: str
    title: str
    abstract: str | None = None
    authors: list[PaperAuthorResponse] = Field(default_factory=list)
    publication_year: int | None = None
    publication_date: str | None = None
    venue: str | None = None
    doi: str | None = None
    openalex_id: str | None = None
    semantic_scholar_id: str | None = None
    arxiv_id: str | None = None
    citation_count: int | None = None
    citation_source: str | None = None
    is_open_access: bool = False
    open_access_pdf_url: str | None = None
    external_url: str | None = None
    topics: list[str] = Field(default_factory=list)
    is_private_upload: bool = False
    created_at: datetime


class LibraryEntryResponse(BaseModel):
    id: str  # project_papers.id
    paper_id: str
    project_id: str | None = None
    project_title: str | None = None
    import_source: str
    is_bookmarked: bool
    reading_status: ReadingStatus
    relevance_score: float | None = None
    relevance_reasons: list[str] = Field(default_factory=list)
    added_at: datetime
    paper: StoredPaperResponse


class ImportResultItem(BaseModel):
    paper_id: str
    library_entry_id: str
    title: str
    status: Literal["imported", "already_in_library"]


class DiscoveryImportResponse(BaseModel):
    imported_count: int
    already_present_count: int
    items: list[ImportResultItem]


class LibraryUpdateRequest(BaseModel):
    is_bookmarked: bool | None = None
    reading_status: ReadingStatus | None = None
    project_id: str | None = None


class DiscoverySearchRequest(BaseModel):
    query: str = Field(min_length=2, max_length=500)
    research_question: str | None = Field(default=None, max_length=1000)
    year_from: int | None = Field(default=None, ge=1800, le=2100)
    year_to: int | None = Field(default=None, ge=1800, le=2100)
    domain: str | None = Field(default=None, max_length=120)
    author: str | None = Field(default=None, max_length=120)
    venue: str | None = Field(default=None, max_length=200)
    open_access_only: bool = False
    sort_by: Literal["relevance", "recency", "citations"] = "relevance"
    providers: list[ProviderName] = Field(
        default_factory=lambda: ["openalex", "semantic_scholar", "arxiv"]
    )
    limit_per_provider: int = Field(default=15, ge=1, le=50)
    max_results: int = Field(default=30, ge=1, le=100)
