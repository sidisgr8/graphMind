"""Typed Pydantic contracts for multi-provider scholarly paper discovery."""

from typing import Literal

from pydantic import BaseModel, Field

ProviderName = Literal["openalex", "crossref", "europe_pmc", "semantic_scholar", "arxiv"]
SortOption = Literal["relevance", "recency", "citations"]


class AuthorInfo(BaseModel):
    name: str
    orcid: str | None = None
    affiliation: str | None = None


class SearchFilters(BaseModel):
    query: str = Field(min_length=2, max_length=500)
    research_question: str | None = Field(default=None, max_length=1000)
    year_from: int | None = Field(default=None, ge=1800, le=2100)
    year_to: int | None = Field(default=None, ge=1800, le=2100)
    domain: str | None = Field(default=None, max_length=120)
    author: str | None = Field(default=None, max_length=120)
    venue: str | None = Field(default=None, max_length=200)
    open_access_only: bool = False
    sort_by: SortOption = "relevance"
    providers: list[ProviderName] = Field(
        default_factory=lambda: ["openalex", "crossref", "europe_pmc", "arxiv", "semantic_scholar"]
    )
    limit_per_provider: int = Field(default=25, ge=1, le=50)
    max_results: int = Field(default=60, ge=1, le=100)


class RelevanceBreakdown(BaseModel):
    score: float  # 0.0 - 100.0 normalized internal relevance score
    bm25_score: float
    title_match_ratio: float
    recency_score: float
    reasons: list[str] = Field(default_factory=list)


class DiscoveredPaper(BaseModel):
    temp_id: str
    title: str
    abstract: str | None = None
    authors: list[AuthorInfo] = Field(default_factory=list)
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
    sources: list[ProviderName] = Field(default_factory=list)
    relevance: RelevanceBreakdown | None = None


class ProviderStatus(BaseModel):
    provider: ProviderName
    status: Literal["ok", "rate_limited", "timeout", "error"]
    result_count: int = 0
    latency_ms: int = 0
    message: str | None = None


class DiscoverySearchResult(BaseModel):
    query: str
    total_unique: int
    total_raw: int
    cached: bool = False
    elapsed_ms: int = 0
    provider_statuses: list[ProviderStatus] = Field(default_factory=list)
    results: list[DiscoveredPaper] = Field(default_factory=list)
