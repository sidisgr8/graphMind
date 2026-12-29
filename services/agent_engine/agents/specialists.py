"""Six specialist research agents with deterministic grounded execution."""

import re
from collections import Counter, defaultdict

from sqlalchemy.orm import Session, joinedload

from services.agent_engine.agents.contracts import (
    ClaimCheck,
    ContradictionFlag,
    CritiqueReport,
    DiscoveryPlan,
    EvidenceBundle,
    EvidencePassage,
    GraphSummaryDelta,
    PaperAnalysisResult,
    ProposedGap,
    ProposedHypothesis,
    ResearchOpportunitySet,
)
from services.api.models.document import PaperMetadata
from services.api.models.research import ProjectPaper, ResearchPaper
from services.document_engine.analyzer import StructuredPaperAnalysis
from services.knowledge_engine.extractor import extract_paper_graph
from services.retrieval_engine.adaptive_rag import run_adaptive_retrieval

_TOKEN_RE = re.compile(r"[a-z0-9]{3,}")


class ResearchDiscoveryAgent:
    """Agent 1: Expands a research topic into targeted scholarly search queries."""

    name = "ResearchDiscoveryAgent"

    def run(self, topic: str, research_question: str | None = None) -> DiscoveryPlan:
        base = topic.strip()
        queries = [base]
        low = base.lower()
        if "survey" not in low and "review" not in low:
            queries.append(f"{base} survey benchmark")
        if "limitation" not in low:
            queries.append(f"{base} limitations evaluation")
        if research_question and research_question.strip().lower() != low:
            queries.append(research_question.strip()[:160])

        return DiscoveryPlan(
            topic=base,
            expanded_queries=queries[:4],
            suggested_providers=["openalex", "semantic_scholar", "arxiv"],
            rationale=(
                "Expanded topic into core, benchmark/survey, and limitations queries across "
                "all three academic providers."
            ),
        )


class PaperAnalysisAgent:
    """Agent 2: Packages stored structured paper analysis with source provenance."""

    name = "PaperAnalysisAgent"

    def run(self, db: Session, owner_id: str, paper_id: str) -> PaperAnalysisResult | None:
        paper = (
            db.query(ResearchPaper)
            .filter(
                ResearchPaper.id == paper_id,
                (ResearchPaper.is_private_upload.is_(False)) | (ResearchPaper.owner_id == owner_id),
            )
            .first()
        )
        if paper is None:
            return None
        meta = db.query(PaperMetadata).filter(PaperMetadata.paper_id == paper_id).first()
        if meta is None or not meta.structured_analysis_json:
            return None
        analysis = StructuredPaperAnalysis.model_validate_json(meta.structured_analysis_json)
        return PaperAnalysisResult(paper_id=paper.id, title=paper.title, analysis=analysis)


class RetrievalAgent:
    """Agent 3: Runs Adaptive GraphRAG and returns a verified EvidenceBundle."""

    name = "RetrievalAgent"

    def run(
        self,
        db: Session,
        owner_id: str,
        query: str,
        project_id: str | None = None,
        paper_ids: list[str] | None = None,
        requested_mode: str = "adaptive",
    ) -> EvidenceBundle:
        res = run_adaptive_retrieval(
            db=db,
            owner_id=owner_id,
            question=query,
            requested_mode=requested_mode,
            project_id=project_id,
            paper_ids=paper_ids,
            top_k=6,
        )
        passages = [
            EvidencePassage(
                chunk_id=h.chunk_id,
                paper_id=h.paper_id,
                paper_title=h.paper_title,
                section_heading=h.section_heading,
                page_start=h.page_start,
                page_end=h.page_end,
                snippet=h.content[:380],
                score=h.score,
            )
            for h in res.hits
        ]
        return EvidenceBundle(
            query=query,
            strategy=res.final_strategy,
            strategy_rationale=res.strategy_rationale,
            escalated=res.escalated,
            evidence_status=res.evidence_status,
            passages=passages,
            graph_paths=res.graph_paths,
        )


def _load_scoped_papers(
    db: Session, owner_id: str, project_id: str | None = None
) -> tuple[list[ResearchPaper], dict[str, PaperMetadata], dict[str, StructuredPaperAnalysis]]:
    pq = db.query(ProjectPaper.paper_id).filter(ProjectPaper.owner_id == owner_id)
    if project_id:
        pq = pq.filter(ProjectPaper.project_id == project_id)
    pids = [r[0] for r in pq.distinct().all()]
    if not pids:
        return [], {}, {}

    papers = (
        db.query(ResearchPaper)
        .options(joinedload(ResearchPaper.authors))
        .filter(ResearchPaper.id.in_(pids))
        .all()
    )
    metas = db.query(PaperMetadata).filter(PaperMetadata.paper_id.in_(pids)).all()
    meta_map = {m.paper_id: m for m in metas}
    analysis_map: dict[str, StructuredPaperAnalysis] = {}
    for pid, meta in meta_map.items():
        if meta.structured_analysis_json:
            try:
                analysis_map[pid] = StructuredPaperAnalysis.model_validate_json(
                    meta.structured_analysis_json
                )
            except Exception:
                continue
    return papers, meta_map, analysis_map


class KnowledgeGraphAgent:
    """Agent 4: Summarizes entity coverage, shared datasets, and shared models across scope."""

    name = "KnowledgeGraphAgent"

    def run(
        self, db: Session, owner_id: str, project_id: str | None = None
    ) -> GraphSummaryDelta:
        papers, meta_map, _ = _load_scoped_papers(db, owner_id, project_id)
        entity_keys: set[tuple[str, str]] = set()
        edge_total = 0
        dataset_papers: dict[str, set[str]] = defaultdict(set)
        model_papers: dict[str, set[str]] = defaultdict(set)

        for paper in papers:
            nodes, edges = extract_paper_graph(paper, meta_map.get(paper.id))
            edge_total += len(edges)
            for n in nodes:
                entity_keys.add((n.node_type, n.canonical_key))
                if n.node_type == "Dataset":
                    dataset_papers[n.label].add(paper.id)
                elif n.node_type == "Model":
                    model_papers[n.label].add(paper.id)

        shared_ds = sorted([d for d, ps in dataset_papers.items() if len(ps) >= 2])
        shared_models = sorted([m for m, ps in model_papers.items() if len(ps) >= 2])
        return GraphSummaryDelta(
            papers_scanned=len(papers),
            unique_entities=len(entity_keys),
            relationships=edge_total,
            shared_datasets=shared_ds,
            shared_models=shared_models,
        )


class CriticalReviewAgent:
    """Agent 5: Challenges claims against retrieved evidence and flags cross-paper divergence."""

    name = "CriticalReviewAgent"

    def run(
        self,
        db: Session,
        owner_id: str,
        evidence: EvidenceBundle | None = None,
        project_id: str | None = None,
        draft_claims: list[str] | None = None,
    ) -> CritiqueReport:
        papers, _, analyses = _load_scoped_papers(db, owner_id, project_id)
        missing_warnings: list[str] = []
        claim_checks: list[ClaimCheck] = []
        contradictions: list[ContradictionFlag] = []

        if evidence is not None:
            if evidence.evidence_status == "insufficient":
                missing_warnings.append(
                    "Retrieved evidence is insufficient to establish a reliable answer."
                )
            elif evidence.evidence_status == "partial":
                missing_warnings.append(
                    "Only one strong passage matched; corroborate with additional sources."
                )

            evidence_text = " ".join(p.snippet.lower() for p in evidence.passages)
            ev_tokens = set(_TOKEN_RE.findall(evidence_text))
            for claim in draft_claims or []:
                c_tokens = set(_TOKEN_RE.findall(claim.lower()))
                overlap = (len(c_tokens & ev_tokens) / len(c_tokens)) if c_tokens else 0.0
                status = (
                    "supported"
                    if overlap >= 0.5
                    else "weakly_supported"
                    if overlap >= 0.25
                    else "unsupported"
                )
                matching_papers = list(
                    {
                        p.paper_id
                        for p in evidence.passages
                        if len(c_tokens & set(_TOKEN_RE.findall(p.snippet.lower()))) >= 2
                    }
                )
                claim_checks.append(
                    ClaimCheck(
                        claim=claim,
                        status=status,
                        supporting_paper_ids=matching_papers,
                        overlap_ratio=round(overlap, 2),
                    )
                )

        # Cross-paper methodological/metric divergence audit
        metric_by_paper: dict[str, set[str]] = {}
        dataset_by_paper: dict[str, set[str]] = {}
        for pid, analysis in analyses.items():
            if analysis.evaluation_metrics:
                metric_by_paper[pid] = {m.lower() for m in analysis.evaluation_metrics}
            if analysis.datasets:
                dataset_by_paper[pid] = {d.lower() for d in analysis.datasets}

        if len(dataset_by_paper) >= 2:
            all_ds = set.union(*dataset_by_paper.values())
            common_ds = set.intersection(*dataset_by_paper.values())
            if all_ds and len(common_ds) < len(all_ds):
                contradictions.append(
                    ContradictionFlag(
                        topic="Dataset non-overlap",
                        description=(
                            "Papers in this collection evaluate on non-identical datasets "
                            f"({', '.join(sorted(all_ds)[:6])}); cross-paper results may not "
                            "be directly comparable."
                        ),
                        paper_ids=list(dataset_by_paper.keys()),
                    )
                )

        if len(metric_by_paper) >= 2:
            all_m = set.union(*metric_by_paper.values())
            common_m = set.intersection(*metric_by_paper.values())
            if all_m and len(common_m) < len(all_m):
                contradictions.append(
                    ContradictionFlag(
                        topic="Evaluation metric mismatch",
                        description=(
                            "Papers report differing evaluation metrics "
                            f"({', '.join(sorted(all_m)[:6])}); verify metric alignment before "
                            "claiming one method outperforms another."
                        ),
                        paper_ids=list(metric_by_paper.keys()),
                    )
                )

        unparsed = len(papers) - len(analyses)
        if unparsed > 0:
            missing_warnings.append(
                f"{unparsed} paper(s) in scope lack full PDF analysis; findings rely on "
                "available metadata only."
            )

        reliability: str = "high"
        if missing_warnings and (
            evidence is None or evidence.evidence_status == "insufficient" or len(analyses) == 0
        ):
            reliability = "low"
        elif missing_warnings or contradictions:
            reliability = "moderate"

        return CritiqueReport(
            overall_reliability=reliability,  # type: ignore[arg-type]
            claim_checks=claim_checks,
            contradictions=contradictions,
            missing_evidence_warnings=missing_warnings,
        )


class ResearchIdeaAgent:
    """Agent 6: Identifies evidence-backed potential gaps and testable hypotheses."""

    name = "ResearchIdeaAgent"

    def run(
        self, db: Session, owner_id: str, project_id: str | None = None
    ) -> ResearchOpportunitySet:
        papers, _, analyses = _load_scoped_papers(db, owner_id, project_id)
        if not papers:
            return ResearchOpportunitySet(gaps=[], hypotheses=[], papers_analyzed=0)

        gaps: list[ProposedGap] = []
        hypotheses: list[ProposedHypothesis] = []

        # 1. Repeated limitation patterns across PDFs (plus abstract fallback when no PDF uploaded)
        limitation_themes = {
            "latency & computational cost": ("latency", "cost", "compute", "slow", "expensive"),
            "entity/extraction noise": ("entity", "extraction", "error", "noise", "parsing"),
            "scalability on long documents": ("long document", "long corpora", "scale", "chunk"),
            "hallucination & faithfulness": ("hallucinat", "ungrounded", "faithful", "factual"),
        }
        for theme, keywords in limitation_themes.items():
            matched_papers: list[str] = []
            matched_quotes: list[str] = []
            for pid, analysis in analyses.items():
                for lim in analysis.limitations:
                    if any(kw in lim.statement.lower() for kw in keywords):
                        if pid not in matched_papers:
                            matched_papers.append(pid)
                        matched_quotes.append(f"{lim.statement} [p.{lim.page_ref or '?'}]")
                        break
            # Also check imported paper abstracts when full PDF analysis isn't available yet
            for paper in papers:
                if paper.id in matched_papers or paper.id in analyses or not paper.abstract:
                    continue
                if any(kw in paper.abstract.lower() for kw in keywords):
                    matched_papers.append(paper.id)
                    matched_quotes.append(
                        f"{paper.title}: {paper.abstract[:220]}… [from abstract]"
                    )
            if matched_papers:
                if len(matched_papers) >= 3:
                    conf = "high"
                elif len(matched_papers) >= 2:
                    conf = "medium"
                else:
                    conf = "low"
                gaps.append(
                    ProposedGap(
                        title=f"Mitigating {theme}",
                        gap_type="repeated_limitation",
                        statement=(
                            f"{len(matched_papers)} paper(s) in this scope address or report "
                            f"constraints related to {theme}, indicating an active opportunity "
                            "for further study."
                        ),
                        supporting_paper_ids=matched_papers,
                        supporting_evidence=matched_quotes[:4],
                        contradicting_evidence=[],
                        rationale=(
                            "Derived from extracted limitation statements and imported paper "
                            "abstracts."
                        ),
                        confidence=conf,  # type: ignore[arg-type]
                        limitations_note=(
                            "Reflects only papers currently indexed in this workspace; does not "
                            "rule out newer solutions in external literature."
                        ),
                        suggested_searches=[f"{theme} mitigation retrieval augmented generation"],
                    )
                )

        # Fallback: if no theme matched yet, note that PDFs should be uploaded for deeper coverage
        if not gaps and papers:
            gaps.append(
                ProposedGap(
                    title="Full-text PDF evaluation coverage gap",
                    gap_type="coverage_gap",
                    statement=(
                        f"{len(papers)} paper(s) are collected in this scope, but full PDF "
                        "methods, datasets, and limitations have not yet been extracted."
                    ),
                    supporting_paper_ids=[p.id for p in papers[:5]],
                    supporting_evidence=[f"Metadata imported: {p.title}" for p in papers[:3]],
                    contradicting_evidence=[],
                    rationale="Upload open-access PDFs for deeper cross-paper gap analysis.",
                    confidence="low",
                    limitations_note="Metadata-only gap; upload PDFs to inspect full results.",
                    suggested_searches=[f"{papers[0].title[:60]} benchmark limitations"],
                )
            )

        # 2. Under-explored Model x Dataset combinations
        all_models: Counter[str] = Counter()
        all_datasets: Counter[str] = Counter()
        observed_pairs: set[tuple[str, str]] = set()
        for analysis in analyses.values():
            for m in analysis.models_or_algorithms:
                all_models[m] += 1
            for d in analysis.datasets:
                all_datasets[d] += 1
            for m in analysis.models_or_algorithms:
                for d in analysis.datasets:
                    observed_pairs.add((m, d))

        missing_combo: tuple[str, str] | None = None
        for m, _ in all_models.most_common(5):
            for d, _ in all_datasets.most_common(5):
                if (m, d) not in observed_pairs:
                    missing_combo = (m, d)
                    break
            if missing_combo:
                break

        if missing_combo:
            m_name, d_name = missing_combo
            gaps.append(
                ProposedGap(
                    title=f"Unexplored evaluation: {m_name} on {d_name}",
                    gap_type="under_explored_combo",
                    statement=(
                        f"Both '{m_name}' and '{d_name}' appear in your collection, but no "
                        "analyzed paper jointly evaluates them."
                    ),
                    supporting_paper_ids=list(analyses.keys())[:5],
                    supporting_evidence=[
                        f"'{m_name}' appears in {all_models[m_name]} paper(s).",
                        f"'{d_name}' appears in {all_datasets[d_name]} paper(s).",
                    ],
                    contradicting_evidence=[],
                    rationale="Sparse cell detected in the extracted Model x Dataset matrix.",
                    confidence="low",
                    limitations_note=(
                        "Absence inside a small workspace collection does not establish global "
                        "novelty; run broader searches first."
                    ),
                    suggested_searches=[f"{m_name} {d_name} benchmark evaluation"],
                )
            )

        # 3. Generate testable hypotheses anchored to identified gaps
        top_datasets = [d for d, _ in all_datasets.most_common(3)]
        top_models = [m for m, _ in all_models.most_common(3)]
        all_metrics = sorted(
            {m for a in analyses.values() for m in a.evaluation_metrics}
        )[:4]

        for gap in gaps[:3]:
            hypotheses.append(
                ProposedHypothesis(
                    statement=(
                        f"Addressing '{gap.title}' through controlled ablation and adaptive "
                        "retrieval strategies will improve evidence quality without increasing "
                        "unsupported claims."
                    ),
                    motivation=gap.statement,
                    gap_title=gap.title,
                    supporting_paper_ids=gap.supporting_paper_ids,
                    methodologies=top_models or ["Hybrid retrieval", "Adaptive GraphRAG"],
                    suggested_datasets=top_datasets or ["HotpotQA", "SciFact"],
                    evaluation_metrics=all_metrics or ["F1", "Exact Match", "MRR", "Latency"],
                    feasibility_note=(
                        "Feasible using open scholarly benchmarks and reproducible ablations."
                    ),
                    limitations_note=gap.limitations_note,
                )
            )

        return ResearchOpportunitySet(
            gaps=gaps,
            hypotheses=hypotheses,
            papers_analyzed=len(analyses),
        )
