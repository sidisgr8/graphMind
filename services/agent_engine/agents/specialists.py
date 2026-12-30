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
        from services.knowledge_engine.extractor import _clip_word_boundary

        papers, meta_map, analyses = _load_scoped_papers(db, owner_id, project_id)
        if not papers:
            return ResearchOpportunitySet(gaps=[], hypotheses=[], papers_analyzed=0)

        gaps: list[ProposedGap] = []
        hypotheses: list[ProposedHypothesis] = []

        # Collect grounded concepts, datasets, metrics, findings, and limitations from PDFs
        # OR abstract-based extraction (strictly grounded in real text, never ML boilerplate!).
        concept_papers: dict[str, set[str]] = defaultdict(set)
        dataset_papers: dict[str, set[str]] = defaultdict(set)
        metric_counts: Counter[str] = Counter()
        lim_entries: list[tuple[str, str, str]] = []  # (paper_id, paper_title, statement)

        for paper in papers:
            analysis = analyses.get(paper.id)
            if analysis is not None:
                for m in analysis.models_or_algorithms:
                    concept_papers[m].add(paper.id)
                for d in analysis.datasets:
                    dataset_papers[d].add(paper.id)
                for met in analysis.evaluation_metrics:
                    metric_counts[met] += 1
                for lim in analysis.limitations[:2]:
                    lim_entries.append((paper.id, paper.title, lim.statement))
            else:
                ext_nodes, _ = extract_paper_graph(paper, meta_map.get(paper.id))
                for n in ext_nodes:
                    if n.node_type == "Model":
                        concept_papers[n.label].add(paper.id)
                    elif n.node_type == "Dataset":
                        dataset_papers[n.label].add(paper.id)
                    elif n.node_type == "Metric":
                        metric_counts[n.label] += 1
                    elif n.node_type == "Limitation":
                        full_stmt = (
                            str(n.properties.get("full_statement"))
                            if n.properties and n.properties.get("full_statement")
                            else n.label
                        )
                        lim_entries.append((paper.id, paper.title, full_stmt))

        shared_concepts = sorted(
            [(c, ps) for c, ps in concept_papers.items() if len(ps) >= 2],
            key=lambda kv: (-len(kv[1]), kv[0].lower()),
        )
        all_concepts_ranked = sorted(
            concept_papers.items(),
            key=lambda kv: (-len(kv[1]), kv[0].lower()),
        )
        top_concepts = [c for c, _ in all_concepts_ranked[:4]]
        top_datasets = [
            d for d, _ in sorted(dataset_papers.items(), key=lambda kv: (-len(kv[1]), kv[0]))[:3]
        ]
        top_metrics = [m for m, _ in metric_counts.most_common(4)]

        # 1. Grounded open challenges & limitations directly quoted from paper text/abstracts
        if lim_entries:
            lim_paper_ids = list(dict.fromkeys(pid for pid, _, _ in lim_entries))
            lim_quotes = [
                f"{title}: “{_clip_word_boundary(stmt, 200)}”"
                for _, title, stmt in lim_entries[:4]
            ]
            focus_label = (
                f" ({', '.join(c for c, _ in shared_concepts[:2])})" if shared_concepts else ""
            )
            conf = (
                "high"
                if len(lim_paper_ids) >= 3
                else "medium"
                if len(lim_paper_ids) >= 2
                else "low"
            )
            search_terms = " ".join(top_concepts[:3]) if top_concepts else papers[0].title[:50]
            gaps.append(
                ProposedGap(
                    title=f"Open challenges & limitations{focus_label}",
                    gap_type="repeated_limitation",
                    statement=(
                        f"{len(lim_paper_ids)} paper(s) in this collection explicitly report "
                        "methodological caveats, false-positive risks, or unresolved limitations "
                        "that warrant follow-up validation."
                    ),
                    supporting_paper_ids=lim_paper_ids,
                    supporting_evidence=lim_quotes,
                    contradicting_evidence=[],
                    rationale=(
                        "Extracted verbatim from limitation statements in analyzed PDFs and "
                        "imported paper abstracts."
                    ),
                    confidence=conf,  # type: ignore[arg-type]
                    limitations_note=(
                        "Reflects only papers currently in this workspace; run broader searches "
                        "to verify whether newer studies have resolved these caveats."
                    ),
                    suggested_searches=[f"{search_terms} limitations validation review"],
                )
            )

        # 2. Validation / coverage gap for shared concepts lacking joint evaluation
        if len(shared_concepts) >= 2:
            c1, ps1 = shared_concepts[0]
            c2, ps2 = shared_concepts[1]
            joint = ps1 & ps2
            union_ids = list(ps1 | ps2)
            gaps.append(
                ProposedGap(
                    title=f"Cross-study synthesis needed: {c1} & {c2}",
                    gap_type="under_explored_combo",
                    statement=(
                        f"Both '{c1}' ({len(ps1)} papers) and '{c2}' ({len(ps2)} papers) recur "
                        f"across this collection, with {len(joint)} paper(s) addressing them "
                        "together. Standardized comparison across both conditions remains open."
                    ),
                    supporting_paper_ids=union_ids[:5],
                    supporting_evidence=[
                        f"'{c1}' appears in {len(ps1)} paper(s) in scope.",
                        f"'{c2}' appears in {len(ps2)} paper(s) in scope.",
                    ],
                    contradicting_evidence=[],
                    rationale=(
                        "Derived from co-occurrence of key domain concepts extracted across "
                        "your workspace papers."
                    ),
                    confidence="medium" if len(union_ids) >= 3 else "low",
                    limitations_note=(
                        "Concept recurrence inside a small collection indicates relevance, not "
                        "proven novelty across the entire literature."
                    ),
                    suggested_searches=[f"{c1} {c2} comparative study"],
                )
            )

        # 3. Full-text PDF coverage gap if metadata-only papers dominate
        unparsed = [p for p in papers if p.id not in analyses]
        if unparsed:
            gaps.append(
                ProposedGap(
                    title="Full-text PDF verification needed",
                    gap_type="coverage_gap",
                    statement=(
                        f"{len(unparsed)} of {len(papers)} paper(s) rely on abstracts and "
                        "metadata only. Upload full PDFs to inspect quantitative tables, "
                        "experimental controls, and page-cited limitations."
                    ),
                    supporting_paper_ids=[p.id for p in unparsed[:5]],
                    supporting_evidence=[f"Abstract only: {p.title}" for p in unparsed[:3]],
                    contradicting_evidence=[],
                    rationale="Full-text analysis yields deeper evidence than abstracts alone.",
                    confidence="low",
                    limitations_note="Metadata-only warning; not a scientific literature gap.",
                    suggested_searches=[
                        f"{_clip_word_boundary(unparsed[0].title, 55)} open access PDF"
                    ],
                )
            )

        # 4. Generate honest, domain-grounded hypotheses (ZERO hardcoded ML benchmarks!)
        for gap in gaps[:3]:
            if gap.gap_type == "coverage_gap":
                continue
            method_label = ", ".join(top_concepts[:2]) if top_concepts else "primary methods"
            hypotheses.append(
                ProposedHypothesis(
                    statement=(
                        f"Systematically testing {method_label} under controlled conditions "
                        f"designed to address '{gap.title}' will clarify conflicting claims "
                        "and tighten empirical uncertainty bounds."
                    ),
                    motivation=gap.statement,
                    gap_title=gap.title,
                    supporting_paper_ids=gap.supporting_paper_ids,
                    methodologies=top_concepts[:4] or ["Controlled comparative study"],
                    suggested_datasets=top_datasets,
                    evaluation_metrics=top_metrics,
                    feasibility_note=(
                        "Refinement recommended: specify domain-appropriate datasets, "
                        "controls, and primary outcome measures before running experiments."
                    ),
                    limitations_note=gap.limitations_note,
                )
            )

        return ResearchOpportunitySet(
            gaps=gaps,
            hypotheses=hypotheses,
            papers_analyzed=len(analyses),
        )

    async def run_with_llm(
        self,
        db: Session,
        owner_id: str,
        project_id: str | None = None,
        llm: object | None = None,
        project_context: str = "",
    ) -> ResearchOpportunitySet:
        """Use the configured LLM to synthesize genuine domain-specific gaps & hypotheses.

        Strictly validates every cited paper ID against the user's real scoped papers so no
        source can ever be hallucinated. Falls back cleanly to run() if LLM is unset or fails.
        """
        import json
        import re

        fallback = self.run(db=db, owner_id=owner_id, project_id=project_id)
        if llm is None:
            return fallback

        papers, _, analyses = _load_scoped_papers(db, owner_id, project_id)
        if not papers:
            return fallback

        idx_to_paper = {i: p for i, p in enumerate(papers[:12], start=1)}
        paper_blocks: list[str] = []
        for idx, p in idx_to_paper.items():
            abs_text = (p.abstract or "").strip()[:1300]
            year = p.publication_year or "n.d."
            venue = p.venue or "Unknown venue"
            paper_blocks.append(
                f"[{idx}] Title: {p.title}\n"
                f"Year: {year} | Venue: {venue}\n"
                f"Abstract: {abs_text or '(no abstract)'}"
            )

        system_prompt = (
            "You are a senior principal investigator analyzing a specific academic research "
            "collection. Identify 2 to 4 GENUINE, domain-specific research gaps and 2 to 3 "
            "sharp, falsifiable, testable hypotheses grounded strictly in the provided papers.\n"
            "Rules:\n"
            "- NEVER use generic AI/NLP/RAG terms (e.g., HotpotQA, F1, MRR, GraphRAG) unless the "
            "papers themselves are actually about those topics.\n"
            "- Cite papers ONLY by integer index in 'paper_indices' (e.g. [1, 3]).\n"
            "- Include verbatim short supporting quotes or concrete facts from the abstracts in "
            "'supporting_evidence'.\n"
            "- Suggest real, useful scholarly search queries for the discipline.\n"
            "- Return STRICT JSON (no markdown fences) matching this exact schema:\n"
            '{"gaps": [{"title": str, "gap_type": "repeated_limitation"|"under_explored_combo"|'
            '"contradiction"|"coverage_gap", "statement": str, "paper_indices": [int], '
            '"supporting_evidence": [str], "contradicting_evidence": [str], "rationale": str, '
            '"confidence": "high"|"medium"|"low", "suggested_searches": [str]}], '
            '"hypotheses": [{"statement": str, "motivation": str, "gap_title": str, '
            '"paper_indices": [int], "methodologies": [str], "suggested_datasets": [str], '
            '"evaluation_metrics": [str], "feasibility_note": str}]}'
        )
        ctx_line = f"Project context: {project_context}\n\n" if project_context else ""
        user_prompt = f"{ctx_line}<papers>\n{chr(10).join(paper_blocks)}\n</papers>"

        try:
            resp = await llm.generate_text(  # type: ignore[attr-defined]
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                temperature=0.25,
                max_tokens=2200,
            )
            raw = resp.text.strip()
            raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw, flags=re.IGNORECASE).strip()
            parsed = json.loads(raw)

            valid_gap_types = {
                "repeated_limitation",
                "under_explored_combo",
                "contradiction",
                "coverage_gap",
            }
            valid_conf = {"high", "medium", "low"}

            llm_gaps: list[ProposedGap] = []
            for g in (parsed.get("gaps") or [])[:5]:
                if not isinstance(g, dict) or not g.get("title") or not g.get("statement"):
                    continue
                pids = [
                    idx_to_paper[int(i)].id
                    for i in (g.get("paper_indices") or [])
                    if isinstance(i, int) and int(i) in idx_to_paper
                ]
                if not pids:
                    pids = [p.id for p in papers[:2]]
                gtype = str(g.get("gap_type", "repeated_limitation"))
                if gtype not in valid_gap_types:
                    gtype = "repeated_limitation"
                conf = str(g.get("confidence", "medium")).lower()
                if conf not in valid_conf:
                    conf = "medium"
                llm_gaps.append(
                    ProposedGap(
                        title=str(g["title"])[:200],
                        gap_type=gtype,  # type: ignore[arg-type]
                        statement=str(g["statement"]),
                        supporting_paper_ids=pids,
                        supporting_evidence=[
                            str(e)[:400] for e in (g.get("supporting_evidence") or [])[:4]
                        ],
                        contradicting_evidence=[
                            str(e)[:300] for e in (g.get("contradicting_evidence") or [])[:3]
                        ],
                        rationale=str(
                            g.get("rationale")
                            or "Synthesized from the scoped papers' abstracts and caveats."
                        ),
                        confidence=conf,  # type: ignore[arg-type]
                        limitations_note=(
                            "Synthesized from papers currently in this workspace; verify against "
                            "the broader published literature before claiming novelty."
                        ),
                        suggested_searches=[
                            str(q)[:160] for q in (g.get("suggested_searches") or [])[:3]
                        ],
                    )
                )

            llm_hyps: list[ProposedHypothesis] = []
            for h in (parsed.get("hypotheses") or [])[:4]:
                if not isinstance(h, dict) or not h.get("statement"):
                    continue
                pids = [
                    idx_to_paper[int(i)].id
                    for i in (h.get("paper_indices") or [])
                    if isinstance(i, int) and int(i) in idx_to_paper
                ]
                if not pids:
                    pids = [p.id for p in papers[:2]]
                llm_hyps.append(
                    ProposedHypothesis(
                        statement=str(h["statement"]),
                        motivation=str(h.get("motivation") or ""),
                        gap_title=str(h.get("gap_title") or ""),
                        supporting_paper_ids=pids,
                        methodologies=[str(m) for m in (h.get("methodologies") or [])[:5]],
                        suggested_datasets=[
                            str(d) for d in (h.get("suggested_datasets") or [])[:4]
                        ],
                        evaluation_metrics=[
                            str(m) for m in (h.get("evaluation_metrics") or [])[:5]
                        ],
                        feasibility_note=str(
                            h.get("feasibility_note")
                            or "Validate scope, controls, and statistical power prior to execution."
                        ),
                        limitations_note=(
                            "Derived from workspace papers; confirm against newer publications."
                        ),
                    )
                )

            if llm_gaps:
                return ResearchOpportunitySet(
                    gaps=llm_gaps,
                    hypotheses=llm_hyps or fallback.hypotheses,
                    papers_analyzed=len(analyses),
                )
        except Exception:
            pass

        return fallback
