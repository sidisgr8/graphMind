"""Strict Pydantic v2 contracts exchanged between GraphMind specialist agents."""

from typing import Literal

from pydantic import BaseModel, Field

from services.document_engine.analyzer import StructuredPaperAnalysis
from services.knowledge_engine.queries import GraphPathEvidence


class DiscoveryPlan(BaseModel):
    topic: str
    expanded_queries: list[str]
    suggested_providers: list[str]
    rationale: str


class EvidencePassage(BaseModel):
    chunk_id: str
    paper_id: str
    paper_title: str
    section_heading: str | None = None
    page_start: int
    page_end: int
    snippet: str
    score: float


class EvidenceBundle(BaseModel):
    query: str
    strategy: str
    strategy_rationale: str
    escalated: bool = False
    evidence_status: Literal["sufficient", "partial", "insufficient"]
    passages: list[EvidencePassage] = Field(default_factory=list)
    graph_paths: list[GraphPathEvidence] = Field(default_factory=list)


class PaperAnalysisResult(BaseModel):
    paper_id: str
    title: str
    analysis: StructuredPaperAnalysis


class GraphSummaryDelta(BaseModel):
    papers_scanned: int
    unique_entities: int
    relationships: int
    shared_datasets: list[str] = Field(default_factory=list)
    shared_models: list[str] = Field(default_factory=list)


class ClaimCheck(BaseModel):
    claim: str
    status: Literal["supported", "weakly_supported", "unsupported"]
    supporting_paper_ids: list[str] = Field(default_factory=list)
    overlap_ratio: float


class ContradictionFlag(BaseModel):
    topic: str
    description: str
    paper_ids: list[str] = Field(default_factory=list)


class CritiqueReport(BaseModel):
    overall_reliability: Literal["high", "moderate", "low"]
    claim_checks: list[ClaimCheck] = Field(default_factory=list)
    contradictions: list[ContradictionFlag] = Field(default_factory=list)
    missing_evidence_warnings: list[str] = Field(default_factory=list)


class ProposedGap(BaseModel):
    title: str
    gap_type: Literal[
        "under_explored_combo",
        "repeated_limitation",
        "conflicting_finding",
        "underused_dataset",
        "coverage_gap",
    ]
    statement: str
    supporting_paper_ids: list[str] = Field(default_factory=list)
    supporting_evidence: list[str] = Field(default_factory=list)
    contradicting_evidence: list[str] = Field(default_factory=list)
    rationale: str
    confidence: Literal["low", "medium", "high"]
    limitations_note: str
    suggested_searches: list[str] = Field(default_factory=list)


class ProposedHypothesis(BaseModel):
    statement: str
    motivation: str
    gap_title: str | None = None
    supporting_paper_ids: list[str] = Field(default_factory=list)
    methodologies: list[str] = Field(default_factory=list)
    suggested_datasets: list[str] = Field(default_factory=list)
    evaluation_metrics: list[str] = Field(default_factory=list)
    feasibility_note: str
    limitations_note: str
    novelty_warning: str = (
        "Not novelty-verified against the full published literature. Conduct additional "
        "systematic searches before treating this direction as novel."
    )


class ResearchOpportunitySet(BaseModel):
    gaps: list[ProposedGap] = Field(default_factory=list)
    hypotheses: list[ProposedHypothesis] = Field(default_factory=list)
    papers_analyzed: int = 0
