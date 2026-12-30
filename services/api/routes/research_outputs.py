"""Phase 8 APIs: literature reviews, research gaps, hypotheses, experiments, and reports/exports."""

import json
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, Query, status
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload

from services.agent_engine.agents.specialists import ResearchIdeaAgent
from services.agent_engine.llm.client import LLMClient
from services.api.core.database import get_db
from services.api.core.exceptions import AppError, NotFoundError
from services.api.deps import AuthContext, get_auth_context
from services.api.models.chat import PaperComparison
from services.api.models.discovery_outputs import (
    ExperimentPlan,
    ExperimentResult,
    GeneratedReport,
    Hypothesis,
    LiteratureReview,
    ResearchGap,
)
from services.api.models.document import PaperMetadata
from services.api.models.research import ProjectPaper, ResearchPaper, ResearchProject
from services.api.routes.chat import get_llm_client
from services.api.schemas.common import MessageResponse
from services.report_engine.experiment_planner import build_experiment_plan_payload
from services.report_engine.exporters import export_csv, export_json, export_markdown, export_pdf
from services.report_engine.literature_review import (
    REVIEW_DISCLAIMER,
    build_literature_review_with_llm,
)


def _project_context_str(db: Session, owner_id: str, project_id: str | None) -> str:
    if not project_id:
        return ""
    proj = (
        db.query(ResearchProject)
        .filter(ResearchProject.id == project_id, ResearchProject.owner_id == owner_id)
        .first()
    )
    if proj is None:
        return ""
    parts = [f"Title: {proj.title}"]
    if proj.domain:
        parts.append(f"Domain: {proj.domain}")
    if proj.research_question:
        parts.append(f"Research question: {proj.research_question}")
    return " | ".join(parts)

router = APIRouter(tags=["research-discovery"])


# ---------- Schemas ----------


class ReviewSection(BaseModel):
    key: str
    title: str
    content_md: str


class ReviewCreateRequest(BaseModel):
    title: str | None = Field(default=None, max_length=240)
    topic: str = Field(min_length=2, max_length=300)
    project_id: str | None = None
    date_from: int | None = Field(default=None, ge=1800, le=2100)
    date_to: int | None = Field(default=None, ge=1800, le=2100)
    depth: Literal["concise", "standard", "deep"] = "standard"


class ReviewUpdateRequest(BaseModel):
    title: str | None = Field(default=None, max_length=240)
    sections: list[ReviewSection] | None = None


class ReviewResponse(BaseModel):
    id: str
    project_id: str | None = None
    title: str
    topic: str
    date_from: int | None = None
    date_to: int | None = None
    depth: str
    paper_ids: list[str]
    sections: list[ReviewSection]
    references: list[str]
    disclaimer: str
    status: str
    created_at: datetime
    updated_at: datetime


class GapAnalyzeRequest(BaseModel):
    project_id: str | None = None


class GapUpdateRequest(BaseModel):
    status: Literal["open", "investigating", "dismissed", "converted"]


class GapResponse(BaseModel):
    id: str
    project_id: str | None = None
    title: str
    gap_type: str
    statement: str
    supporting_paper_ids: list[str]
    supporting_evidence: list[str]
    contradicting_evidence: list[str]
    rationale: str
    confidence: str
    limitations_note: str
    suggested_searches: list[str]
    status: str
    created_at: datetime


class HypothesisGenerateRequest(BaseModel):
    project_id: str | None = None
    gap_id: str | None = None


class HypothesisUpdateRequest(BaseModel):
    statement: str | None = Field(default=None, min_length=5)
    status: Literal["draft", "saved", "archived"] | None = None


class HypothesisResponse(BaseModel):
    id: str
    project_id: str | None = None
    gap_id: str | None = None
    statement: str
    motivation: str
    supporting_papers: list[str]
    methodologies: list[str]
    suggested_datasets: list[str]
    evaluation_metrics: list[str]
    feasibility_note: str
    limitations_note: str
    novelty_warning: str
    status: str
    created_at: datetime


class ExperimentCreateRequest(BaseModel):
    title: str | None = Field(default=None, max_length=240)
    project_id: str | None = None
    hypothesis_id: str | None = None
    objective: str | None = None


class ExperimentResultCreateRequest(BaseModel):
    config: dict[str, object] = Field(default_factory=dict)
    metrics_result: dict[str, object] = Field(default_factory=dict)
    notes_md: str | None = None


class ExperimentResultResponse(BaseModel):
    id: str
    config: dict[str, object]
    metrics_result: dict[str, object]
    notes_md: str | None = None
    execution_mode: str
    created_at: datetime


class ExperimentPlanResponse(BaseModel):
    id: str
    project_id: str | None = None
    hypothesis_id: str | None = None
    title: str
    objective: str
    independent_vars: list[str]
    dependent_vars: list[str]
    baselines: list[str]
    datasets: list[str]
    metrics: list[str]
    procedure_md: str
    expected_challenges: list[str]
    reproducibility: list[str]
    code_template_py: str
    results: list[ExperimentResultResponse] = Field(default_factory=list)
    created_at: datetime


class ReportCreateRequest(BaseModel):
    report_type: Literal[
        "literature_review",
        "comparison",
        "research_gaps",
        "hypotheses",
        "experiment_plan",
    ]
    source_id: str | None = None
    project_id: str | None = None
    title: str | None = None


class ReportResponse(BaseModel):
    id: str
    report_type: str
    source_id: str | None = None
    title: str
    status: str
    created_at: datetime


# ---------- Serializers ----------


def _ser_review(r: LiteratureReview) -> ReviewResponse:
    return ReviewResponse(
        id=r.id,
        project_id=r.project_id,
        title=r.title,
        topic=r.topic,
        date_from=r.date_from,
        date_to=r.date_to,
        depth=r.depth,
        paper_ids=json.loads(r.paper_ids_json),
        sections=[ReviewSection(**s) for s in json.loads(r.sections_json)],
        references=json.loads(r.references_json),
        disclaimer=r.disclaimer,
        status=r.status,
        created_at=r.created_at,
        updated_at=r.updated_at,
    )


def _ser_gap(g: ResearchGap) -> GapResponse:
    return GapResponse(
        id=g.id,
        project_id=g.project_id,
        title=g.title,
        gap_type=g.gap_type,
        statement=g.statement,
        supporting_paper_ids=json.loads(g.supporting_paper_ids_json),
        supporting_evidence=json.loads(g.supporting_evidence_json),
        contradicting_evidence=json.loads(g.contradicting_evidence_json),
        rationale=g.rationale,
        confidence=g.confidence,
        limitations_note=g.limitations_note,
        suggested_searches=json.loads(g.suggested_searches_json),
        status=g.status,
        created_at=g.created_at,
    )


def _ser_hyp(h: Hypothesis) -> HypothesisResponse:
    return HypothesisResponse(
        id=h.id,
        project_id=h.project_id,
        gap_id=h.gap_id,
        statement=h.statement,
        motivation=h.motivation,
        supporting_papers=json.loads(h.supporting_papers_json),
        methodologies=json.loads(h.methodologies_json),
        suggested_datasets=json.loads(h.suggested_datasets_json),
        evaluation_metrics=json.loads(h.evaluation_metrics_json),
        feasibility_note=h.feasibility_note,
        limitations_note=h.limitations_note,
        novelty_warning=h.novelty_warning,
        status=h.status,
        created_at=h.created_at,
    )


def _ser_exp(db: Session, e: ExperimentPlan) -> ExperimentPlanResponse:
    res_rows = (
        db.query(ExperimentResult)
        .filter(
            ExperimentResult.experiment_plan_id == e.id,
            ExperimentResult.owner_id == e.owner_id,
        )
        .order_by(ExperimentResult.created_at.desc())
        .all()
    )
    return ExperimentPlanResponse(
        id=e.id,
        project_id=e.project_id,
        hypothesis_id=e.hypothesis_id,
        title=e.title,
        objective=e.objective,
        independent_vars=json.loads(e.independent_vars_json),
        dependent_vars=json.loads(e.dependent_vars_json),
        baselines=json.loads(e.baselines_json),
        datasets=json.loads(e.datasets_json),
        metrics=json.loads(e.metrics_json),
        procedure_md=e.procedure_md,
        expected_challenges=json.loads(e.expected_challenges_json),
        reproducibility=json.loads(e.reproducibility_json),
        code_template_py=e.code_template_py,
        results=[
            ExperimentResultResponse(
                id=r.id,
                config=json.loads(r.config_json),
                metrics_result=json.loads(r.metrics_result_json),
                notes_md=r.notes_md,
                execution_mode=r.execution_mode,
                created_at=r.created_at,
            )
            for r in res_rows
        ],
        created_at=e.created_at,
    )


# ---------- Literature Reviews ----------


@router.get("/reviews", response_model=list[ReviewResponse])
def list_reviews(
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> list[ReviewResponse]:
    rows = (
        db.query(LiteratureReview)
        .filter(LiteratureReview.owner_id == auth.user.id)
        .order_by(LiteratureReview.updated_at.desc())
        .all()
    )
    return [_ser_review(r) for r in rows]


@router.post("/reviews", response_model=ReviewResponse, status_code=status.HTTP_201_CREATED)
async def generate_review(
    payload: ReviewCreateRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
    llm: LLMClient | None = Depends(get_llm_client),
) -> ReviewResponse:
    pq = db.query(ProjectPaper.paper_id).filter(ProjectPaper.owner_id == auth.user.id)
    if payload.project_id:
        pq = pq.filter(ProjectPaper.project_id == payload.project_id)
    pids = [r[0] for r in pq.distinct().all()]
    if not pids:
        raise AppError(
            "NO_PAPERS", "Import or upload at least one paper before generating a review."
        )

    query = (
        db.query(ResearchPaper)
        .options(joinedload(ResearchPaper.authors))
        .filter(ResearchPaper.id.in_(pids))
    )
    if payload.date_from is not None:
        query = query.filter(
            (ResearchPaper.publication_year.is_(None))
            | (ResearchPaper.publication_year >= payload.date_from)
        )
    if payload.date_to is not None:
        query = query.filter(
            (ResearchPaper.publication_year.is_(None))
            | (ResearchPaper.publication_year <= payload.date_to)
        )
    papers = query.all()
    if not papers:
        raise AppError("NO_PAPERS_IN_RANGE", "No papers match the selected publication year range.")

    metas = db.query(PaperMetadata).filter(PaperMetadata.paper_id.in_([p.id for p in papers])).all()
    meta_map = {m.paper_id: m for m in metas}
    sections, refs = await build_literature_review_with_llm(
        payload.topic, papers, meta_map, depth=payload.depth, llm=llm
    )

    review = LiteratureReview(
        owner_id=auth.user.id,
        project_id=payload.project_id,
        title=payload.title or f"Literature Review: {payload.topic[:120]}",
        topic=payload.topic,
        date_from=payload.date_from,
        date_to=payload.date_to,
        depth=payload.depth,
        paper_ids_json=json.dumps([p.id for p in papers]),
        sections_json=json.dumps(sections),
        references_json=json.dumps(refs),
        disclaimer=REVIEW_DISCLAIMER,
    )
    db.add(review)
    db.commit()
    db.refresh(review)
    return _ser_review(review)


@router.patch("/reviews/{review_id}", response_model=ReviewResponse)
def update_review(
    review_id: str,
    payload: ReviewUpdateRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> ReviewResponse:
    review = (
        db.query(LiteratureReview)
        .filter(LiteratureReview.id == review_id, LiteratureReview.owner_id == auth.user.id)
        .first()
    )
    if review is None:
        raise NotFoundError("Literature review not found.")
    if payload.title is not None:
        review.title = payload.title.strip()
    if payload.sections is not None:
        review.sections_json = json.dumps([s.model_dump() for s in payload.sections])
    db.commit()
    db.refresh(review)
    return _ser_review(review)


@router.delete("/reviews/{review_id}", response_model=MessageResponse)
def delete_review(
    review_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> MessageResponse:
    review = (
        db.query(LiteratureReview)
        .filter(LiteratureReview.id == review_id, LiteratureReview.owner_id == auth.user.id)
        .first()
    )
    if review is None:
        raise NotFoundError("Literature review not found.")
    db.delete(review)
    db.commit()
    return MessageResponse(message="Literature review deleted.")


# ---------- Research Gaps ----------


@router.get("/research-gaps", response_model=list[GapResponse])
def list_gaps(
    project_id: str | None = Query(default=None),
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> list[GapResponse]:
    q = db.query(ResearchGap).filter(ResearchGap.owner_id == auth.user.id)
    if project_id:
        q = q.filter(ResearchGap.project_id == project_id)
    return [_ser_gap(g) for g in q.order_by(ResearchGap.created_at.desc()).all()]


@router.post("/research-gaps/analyze", response_model=list[GapResponse], status_code=201)
async def analyze_gaps(
    payload: GapAnalyzeRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
    llm: LLMClient | None = Depends(get_llm_client),
) -> list[GapResponse]:
    ctx = _project_context_str(db, auth.user.id, payload.project_id)
    opps = await ResearchIdeaAgent().run_with_llm(
        db=db,
        owner_id=auth.user.id,
        project_id=payload.project_id,
        llm=llm,
        project_context=ctx,
    )
    created: list[ResearchGap] = []
    for g in opps.gaps:
        row = ResearchGap(
            owner_id=auth.user.id,
            project_id=payload.project_id,
            title=g.title,
            gap_type=g.gap_type,
            statement=g.statement,
            supporting_paper_ids_json=json.dumps(g.supporting_paper_ids),
            supporting_evidence_json=json.dumps(g.supporting_evidence),
            contradicting_evidence_json=json.dumps(g.contradicting_evidence),
            rationale=g.rationale,
            confidence=g.confidence,
            limitations_note=g.limitations_note,
            suggested_searches_json=json.dumps(g.suggested_searches),
        )
        db.add(row)
        created.append(row)
    db.commit()
    for row in created:
        db.refresh(row)
    return [_ser_gap(r) for r in created]


@router.patch("/research-gaps/{gap_id}", response_model=GapResponse)
def update_gap(
    gap_id: str,
    payload: GapUpdateRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> GapResponse:
    gap = (
        db.query(ResearchGap)
        .filter(ResearchGap.id == gap_id, ResearchGap.owner_id == auth.user.id)
        .first()
    )
    if gap is None:
        raise NotFoundError("Research gap not found.")
    gap.status = payload.status
    db.commit()
    db.refresh(gap)
    return _ser_gap(gap)


@router.delete("/research-gaps/{gap_id}", response_model=MessageResponse)
def delete_research_gap(
    gap_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> MessageResponse:
    gap = (
        db.query(ResearchGap)
        .filter(ResearchGap.id == gap_id, ResearchGap.owner_id == auth.user.id)
        .first()
    )
    if gap is None:
        raise NotFoundError("Research gap not found.")
    db.delete(gap)
    db.commit()
    return MessageResponse(message="Research gap deleted.")


# ---------- Hypotheses ----------


@router.get("/hypotheses", response_model=list[HypothesisResponse])
def list_hypotheses(
    project_id: str | None = Query(default=None),
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> list[HypothesisResponse]:
    q = db.query(Hypothesis).filter(Hypothesis.owner_id == auth.user.id)
    if project_id:
        q = q.filter(Hypothesis.project_id == project_id)
    return [_ser_hyp(h) for h in q.order_by(Hypothesis.created_at.desc()).all()]


@router.post("/hypotheses/generate", response_model=list[HypothesisResponse], status_code=201)
async def generate_hypotheses(
    payload: HypothesisGenerateRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
    llm: LLMClient | None = Depends(get_llm_client),
) -> list[HypothesisResponse]:
    ctx = _project_context_str(db, auth.user.id, payload.project_id)
    opps = await ResearchIdeaAgent().run_with_llm(
        db=db,
        owner_id=auth.user.id,
        project_id=payload.project_id,
        llm=llm,
        project_context=ctx,
    )
    created: list[Hypothesis] = []
    for h in opps.hypotheses:
        row = Hypothesis(
            owner_id=auth.user.id,
            project_id=payload.project_id,
            gap_id=payload.gap_id,
            statement=h.statement,
            motivation=h.motivation,
            supporting_papers_json=json.dumps(h.supporting_paper_ids),
            methodologies_json=json.dumps(h.methodologies),
            suggested_datasets_json=json.dumps(h.suggested_datasets),
            evaluation_metrics_json=json.dumps(h.evaluation_metrics),
            feasibility_note=h.feasibility_note,
            limitations_note=h.limitations_note,
            novelty_warning=h.novelty_warning,
        )
        db.add(row)
        created.append(row)
    db.commit()
    for row in created:
        db.refresh(row)
    return [_ser_hyp(r) for r in created]


@router.patch("/hypotheses/{hypothesis_id}", response_model=HypothesisResponse)
def update_hypothesis(
    hypothesis_id: str,
    payload: HypothesisUpdateRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> HypothesisResponse:
    hyp = (
        db.query(Hypothesis)
        .filter(Hypothesis.id == hypothesis_id, Hypothesis.owner_id == auth.user.id)
        .first()
    )
    if hyp is None:
        raise NotFoundError("Hypothesis not found.")
    if payload.statement is not None:
        hyp.statement = payload.statement.strip()
    if payload.status is not None:
        hyp.status = payload.status
    db.commit()
    db.refresh(hyp)
    return _ser_hyp(hyp)


@router.delete("/hypotheses/{hypothesis_id}", response_model=MessageResponse)
def delete_hypothesis(
    hypothesis_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> MessageResponse:
    hyp = (
        db.query(Hypothesis)
        .filter(Hypothesis.id == hypothesis_id, Hypothesis.owner_id == auth.user.id)
        .first()
    )
    if hyp is None:
        raise NotFoundError("Hypothesis not found.")
    db.delete(hyp)
    db.commit()
    return MessageResponse(message="Hypothesis deleted.")


# ---------- Experiment Planner ----------


@router.get("/experiments", response_model=list[ExperimentPlanResponse])
def list_experiments(
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> list[ExperimentPlanResponse]:
    rows = (
        db.query(ExperimentPlan)
        .filter(ExperimentPlan.owner_id == auth.user.id)
        .order_by(ExperimentPlan.created_at.desc())
        .all()
    )
    return [_ser_exp(db, r) for r in rows]


@router.post("/experiments", response_model=ExperimentPlanResponse, status_code=201)
def create_experiment_plan(
    payload: ExperimentCreateRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> ExperimentPlanResponse:
    methodologies: list[str] = []
    datasets: list[str] = []
    metrics: list[str] = []
    statement = payload.objective or "Compare proposed intervention against control baselines."
    project_id = payload.project_id

    if payload.hypothesis_id:
        hyp = (
            db.query(Hypothesis)
            .filter(Hypothesis.id == payload.hypothesis_id, Hypothesis.owner_id == auth.user.id)
            .first()
        )
        if hyp is None:
            raise NotFoundError("Hypothesis not found.")
        statement = hyp.statement
        project_id = project_id or hyp.project_id
        methodologies = json.loads(hyp.methodologies_json)
        datasets = json.loads(hyp.suggested_datasets_json)
        metrics = json.loads(hyp.evaluation_metrics_json)

    from services.knowledge_engine.extractor import _clip_word_boundary

    title = payload.title or f"Study Plan: {_clip_word_boundary(statement, 78)}"
    built = build_experiment_plan_payload(title, statement, methodologies, datasets, metrics)

    plan = ExperimentPlan(
        owner_id=auth.user.id,
        project_id=project_id,
        hypothesis_id=payload.hypothesis_id,
        title=title[:240],
        objective=str(built["objective"]),
        independent_vars_json=json.dumps(built["independent_vars"]),
        dependent_vars_json=json.dumps(built["dependent_vars"]),
        baselines_json=json.dumps(built["baselines"]),
        datasets_json=json.dumps(built["datasets"]),
        metrics_json=json.dumps(built["metrics"]),
        procedure_md=str(built["procedure_md"]),
        expected_challenges_json=json.dumps(built["expected_challenges"]),
        reproducibility_json=json.dumps(built["reproducibility"]),
        code_template_py=str(built["code_template_py"]),
    )
    db.add(plan)
    db.commit()
    db.refresh(plan)
    return _ser_exp(db, plan)


@router.post("/experiments/{experiment_id}/results", response_model=ExperimentResultResponse)
def log_experiment_result(
    experiment_id: str,
    payload: ExperimentResultCreateRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> ExperimentResultResponse:
    plan = (
        db.query(ExperimentPlan)
        .filter(ExperimentPlan.id == experiment_id, ExperimentPlan.owner_id == auth.user.id)
        .first()
    )
    if plan is None:
        raise NotFoundError("Experiment plan not found.")
    row = ExperimentResult(
        experiment_plan_id=plan.id,
        owner_id=auth.user.id,
        config_json=json.dumps(payload.config),
        metrics_result_json=json.dumps(payload.metrics_result),
        notes_md=payload.notes_md,
        execution_mode="manual_entry",
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return ExperimentResultResponse(
        id=row.id,
        config=json.loads(row.config_json),
        metrics_result=json.loads(row.metrics_result_json),
        notes_md=row.notes_md,
        execution_mode=row.execution_mode,
        created_at=row.created_at,
    )


@router.delete("/experiments/{experiment_id}", response_model=MessageResponse)
def delete_experiment_plan(
    experiment_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> MessageResponse:
    plan = (
        db.query(ExperimentPlan)
        .filter(ExperimentPlan.id == experiment_id, ExperimentPlan.owner_id == auth.user.id)
        .first()
    )
    if plan is None:
        raise NotFoundError("Experiment plan not found.")
    db.delete(plan)
    db.commit()
    return MessageResponse(message="Study plan deleted.")


# ---------- Reports & Exports ----------


@router.get("/reports", response_model=list[ReportResponse])
def list_reports(
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> list[ReportResponse]:
    rows = (
        db.query(GeneratedReport)
        .filter(GeneratedReport.owner_id == auth.user.id)
        .order_by(GeneratedReport.created_at.desc())
        .all()
    )
    return [
        ReportResponse(
            id=r.id,
            report_type=r.report_type,
            source_id=r.source_id,
            title=r.title,
            status=r.status,
            created_at=r.created_at,
        )
        for r in rows
    ]


@router.post("/reports", response_model=ReportResponse, status_code=201)
def create_report(
    payload: ReportCreateRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> ReportResponse:
    from services.api.models.research import ResearchProject

    project_title: str | None = None
    if payload.project_id:
        proj = (
            db.query(ResearchProject)
            .filter(
                ResearchProject.id == payload.project_id,
                ResearchProject.owner_id == auth.user.id,
            )
            .first()
        )
        if proj is not None:
            project_title = proj.title

    base_label = payload.report_type.replace("_", " ").title()
    default_title = f"{project_title}: {base_label}" if project_title else f"{base_label} Report"
    title = payload.title or default_title
    md_parts: list[str] = []
    structured: dict[str, object] = {}

    def _paper_title_map(paper_ids: set[str]) -> dict[str, str]:
        if not paper_ids:
            return {}
        rows = (
            db.query(ResearchPaper.id, ResearchPaper.title)
            .filter(ResearchPaper.id.in_(list(paper_ids)))
            .all()
        )
        return {r[0]: r[1] for r in rows}

    if payload.report_type == "literature_review" and payload.source_id:
        rev = (
            db.query(LiteratureReview)
            .filter(
                LiteratureReview.id == payload.source_id,
                LiteratureReview.owner_id == auth.user.id,
            )
            .first()
        )
        if rev is None:
            raise NotFoundError("Literature review not found.")
        title = payload.title or rev.title
        secs = json.loads(rev.sections_json)
        refs = json.loads(rev.references_json)
        md_parts.append(f"> {rev.disclaimer}")
        for s in secs:
            md_parts.append(f"## {s['title']}\n\n{s['content_md']}")
        if refs:
            md_parts.append("## References\n\n" + "\n".join(f"- {r}" for r in refs))
        structured = {"topic": rev.topic, "sections": secs, "references": refs}

    elif payload.report_type == "comparison" and payload.source_id:
        comp = (
            db.query(PaperComparison)
            .filter(
                PaperComparison.id == payload.source_id,
                PaperComparison.owner_id == auth.user.id,
            )
            .first()
        )
        if comp is None:
            raise NotFoundError("Comparison not found.")
        title = payload.title or comp.title
        structured = json.loads(comp.matrix_json)
        paper_names = {
            p["id"]: p["title"]
            for p in structured.get("papers", [])  # type: ignore[union-attr]
            if isinstance(p, dict)
        }
        for w in structured.get("warnings", []):  # type: ignore[union-attr]
            if isinstance(w, dict):
                md_parts.append(f"> {w.get('message', '')}")
        for row in structured.get("rows", []):  # type: ignore[union-attr]
            lines = [f"## {row['label']}"]
            for cell in row.get("cells", []):
                pname = paper_names.get(cell.get("paper_id"), "Paper")
                lines.append(f"- **{pname}:** {cell['value']}")
            md_parts.append("\n".join(lines))

    elif payload.report_type == "research_gaps":
        q = db.query(ResearchGap).filter(ResearchGap.owner_id == auth.user.id)
        if payload.project_id:
            q = q.filter(ResearchGap.project_id == payload.project_id)
        raw_gaps = q.order_by(ResearchGap.created_at.desc()).all()
        # Deduplicate repeated identical gap titles within the same report
        seen_titles: set[str] = set()
        gaps: list[ResearchGap] = []
        for g in raw_gaps:
            key = g.title.strip().lower()
            if key not in seen_titles:
                seen_titles.add(key)
                gaps.append(g)

        all_pids: set[str] = set()
        for g in gaps:
            all_pids.update(json.loads(g.supporting_paper_ids_json))
        title_map = _paper_title_map(all_pids)

        if project_title:
            md_parts.append(
                f"> Project scope: {project_title} ({len(gaps)} unique gap"
                f"{'s' if len(gaps) != 1 else ''})"
            )
        serialized_gaps: list[dict[str, object]] = []
        for idx, g in enumerate(gaps, start=1):
            sg = _ser_gap(g)
            ev = sg.supporting_evidence
            searches = sg.suggested_searches
            paper_titles = [title_map[pid] for pid in sg.supporting_paper_ids if pid in title_map]
            d = sg.model_dump(mode="json")
            d["supporting_papers"] = paper_titles
            serialized_gaps.append(d)

            block = [
                f"## {idx}. {g.title}",
                f"**Type:** {g.gap_type.replace('_', ' ').title()}  |  "
                f"**Confidence:** {g.confidence.title()}  |  **Status:** {g.status.title()}",
                g.statement,
            ]
            if ev:
                block.append("### Supporting Evidence")
                block.extend(f"- {item}" for item in ev)
            if paper_titles:
                block.append("### Source Papers")
                block.extend(f"- {pt}" for pt in paper_titles)
            if sg.rationale:
                block.append(f"**Rationale:** {sg.rationale}")
            if searches:
                block.append("### Suggested Follow-Up Searches")
                block.extend(f"- {sq}" for sq in searches)
            block.append(f"> Scope note: {g.limitations_note}")
            md_parts.append("\n\n".join(block))
        structured = {"project": project_title, "gaps": serialized_gaps}

    elif payload.report_type == "hypotheses":
        q = db.query(Hypothesis).filter(Hypothesis.owner_id == auth.user.id)
        if payload.project_id:
            q = q.filter(Hypothesis.project_id == payload.project_id)
        raw_hyps = q.order_by(Hypothesis.created_at.desc()).all()
        seen_stmts: set[str] = set()
        hyps: list[Hypothesis] = []
        for h in raw_hyps:
            key = h.statement.strip().lower()
            if key not in seen_stmts:
                seen_stmts.add(key)
                hyps.append(h)

        all_pids = set()
        for h in hyps:
            all_pids.update(json.loads(h.supporting_papers_json))
        title_map = _paper_title_map(all_pids)

        if project_title:
            md_parts.append(
                f"> Project scope: {project_title} ({len(hyps)} unique hypothes"
                f"{'es' if len(hyps) != 1 else 'is'})"
            )
        serialized_hyps: list[dict[str, object]] = []
        for idx, h in enumerate(hyps, start=1):
            sh = _ser_hyp(h)
            paper_titles = [title_map[pid] for pid in sh.supporting_papers if pid in title_map]
            d = sh.model_dump(mode="json")
            d["supporting_papers"] = paper_titles
            serialized_hyps.append(d)

            block = [
                f"## Hypothesis {idx}",
                sh.statement,
                f"**Motivation:** {sh.motivation}",
            ]
            if sh.methodologies:
                block.append(f"**Methods / Concepts:** {', '.join(sh.methodologies)}")
            if sh.suggested_datasets:
                block.append(f"**Datasets / Targets:** {', '.join(sh.suggested_datasets)}")
            if sh.evaluation_metrics:
                block.append(f"**Evaluation Metrics:** {', '.join(sh.evaluation_metrics)}")
            if paper_titles:
                block.append("### Supporting Papers")
                block.extend(f"- {pt}" for pt in paper_titles)
            if sh.feasibility_note:
                block.append(f"**Feasibility:** {sh.feasibility_note}")
            if sh.limitations_note:
                block.append(f"**Scope Limitation:** {sh.limitations_note}")
            block.append(f"> Novelty caution: {sh.novelty_warning}")
            md_parts.append("\n\n".join(block))
        structured = {"project": project_title, "hypotheses": serialized_hyps}

    elif payload.report_type == "experiment_plan" and payload.source_id:
        plan = (
            db.query(ExperimentPlan)
            .filter(
                ExperimentPlan.id == payload.source_id,
                ExperimentPlan.owner_id == auth.user.id,
            )
            .first()
        )
        if plan is None:
            raise NotFoundError("Experiment plan not found.")
        title = payload.title or plan.title
        sp = _ser_exp(db, plan)
        structured = sp.model_dump(mode="json")
        md_parts.extend(
            [
                f"## Objective\n\n{sp.objective}",
                "## Baselines & Controls\n\n" + "\n".join(f"- {b}" for b in sp.baselines),
                "## Variables & Metrics\n\n"
                + f"**Independent variables:** {'; '.join(sp.independent_vars)}\n\n"
                + f"**Datasets / Targets:** {'; '.join(sp.datasets)}\n\n"
                + f"**Metrics:** {'; '.join(sp.metrics)}",
                f"## Procedure\n\n{sp.procedure_md}",
                "## Expected Challenges\n\n"
                + "\n".join(f"- {c}" for c in sp.expected_challenges),
                "## Reproducibility Checklist\n\n"
                + "\n".join(f"- {r}" for r in sp.reproducibility),
            ]
        )
    else:
        raise AppError("INVALID_REPORT_SOURCE", "Provide a valid source_id for this report type.")

    report = GeneratedReport(
        owner_id=auth.user.id,
        project_id=payload.project_id,
        report_type=payload.report_type,
        source_id=payload.source_id,
        title=title[:240],
        content_md="\n\n---\n\n".join(md_parts) or "No items found for the selected scope.",
        structured_json=json.dumps(structured),
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return ReportResponse(
        id=report.id,
        report_type=report.report_type,
        source_id=report.source_id,
        title=report.title,
        status=report.status,
        created_at=report.created_at,
    )


@router.delete("/reports/{report_id}", response_model=MessageResponse)
def delete_report(
    report_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> MessageResponse:
    report = (
        db.query(GeneratedReport)
        .filter(GeneratedReport.id == report_id, GeneratedReport.owner_id == auth.user.id)
        .first()
    )
    if report is None:
        raise NotFoundError("Report not found.")
    db.delete(report)
    db.commit()
    return MessageResponse(message="Report deleted.")


@router.get("/reports/{report_id}/export")
def export_report(
    report_id: str,
    format: Literal["pdf", "markdown", "csv", "json"] = Query(default="markdown"),
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> Response:
    report = (
        db.query(GeneratedReport)
        .filter(GeneratedReport.id == report_id, GeneratedReport.owner_id == auth.user.id)
        .first()
    )
    if report is None:
        raise NotFoundError("Report not found.")

    structured = json.loads(report.structured_json)
    safe_slug = "".join(c if c.isalnum() else "_" for c in report.title.lower())[:48] or "report"

    if format == "pdf":
        data = export_pdf(
            report.title,
            report.content_md,
            subtitle=report.report_type.replace("_", " ").title(),
        )
        return Response(
            content=data,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{safe_slug}.pdf"'},
        )
    if format == "json":
        data = export_json(report.title, structured)
        return Response(
            content=data,
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="{safe_slug}.json"'},
        )
    if format == "csv":
        data = export_csv(structured)
        return Response(
            content=data,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{safe_slug}.csv"'},
        )
    data = export_markdown(report.title, report.content_md)
    return Response(
        content=data,
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{safe_slug}.md"'},
    )
