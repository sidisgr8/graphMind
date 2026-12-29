"""Adaptive GraphRAG complexity router, reranker, and multi-hop evidence fusion."""

import re
from typing import Literal

from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from services.agent_engine.grounding import assess_evidence_status
from services.knowledge_engine.queries import GraphPathEvidence, find_multi_hop_context
from services.retrieval_engine.indexing.index import ChunkSearchHit, search_user_chunks

RetrievalStrategy = Literal["vector", "hybrid", "adaptive_graphrag"]

_WORD_RE = re.compile(r"[a-z0-9]{2,}")

_MULTI_HOP_CUES = (
    "improve upon",
    "same dataset",
    "same datasets",
    "later studies",
    "across papers",
    "across these",
    "contradict",
    "conflict",
    "authors who",
    "worked on",
    "which approaches",
    "relationship between",
    "how do",
    "connected",
    "lineage",
    "compare",
    "limitations",
    "both papers",
    "multi-hop",
    "extend",
)

_HYBRID_CUES = (
    "dataset",
    "metric",
    "benchmark",
    "algorithm",
    "model",
    "bert",
    "roberta",
    "llama",
    "gpt",
    "bm25",
    "rag",
    "graphrag",
    "f1",
    "mrr",
    "ndcg",
    "accuracy",
    "exact match",
    "hotpotqa",
    "scifact",
    "squad",
)

_KEY_SECTIONS = ("abstract", "evaluation", "results", "limitations", "conclusion", "methodology")


class RoutingDecision(BaseModel):
    strategy: RetrievalStrategy
    complexity_score: float
    rationale: str
    signals: list[str] = Field(default_factory=list)


class AdaptiveRetrievalResult(BaseModel):
    hits: list[ChunkSearchHit] = Field(default_factory=list)
    graph_paths: list[GraphPathEvidence] = Field(default_factory=list)
    initial_strategy: RetrievalStrategy
    final_strategy: RetrievalStrategy
    strategy_rationale: str
    escalated: bool = False
    candidate_count: int = 0
    evidence_status: Literal["sufficient", "partial", "insufficient"] = "insufficient"
    signals: list[str] = Field(default_factory=list)

    model_config = {"arbitrary_types_allowed": True}


def classify_query_complexity(
    question: str,
    scope_type: str = "library",
    scope_paper_count: int = 0,
) -> RoutingDecision:
    """Deterministically estimate query complexity and choose the cost-optimal strategy."""
    low = question.lower().strip()
    tokens = _WORD_RE.findall(low)
    signals: list[str] = []
    score = 0.0

    mh_hits = [cue for cue in _MULTI_HOP_CUES if cue in low]
    if mh_hits:
        score += 0.55 + 0.1 * min(len(mh_hits), 3)
        signals.append(f"multi-hop/cross-paper cues ({', '.join(mh_hits[:2])})")

    hyb_hits = [cue for cue in _HYBRID_CUES if cue in low]
    if hyb_hits:
        score += 0.25 + 0.05 * min(len(hyb_hits), 3)
        signals.append(f"domain terms ({', '.join(hyb_hits[:3])})")

    if len(tokens) >= 12:
        score += 0.15
        signals.append("long analytical query")
    elif len(tokens) <= 5 and scope_paper_count == 1:
        score -= 0.15
        signals.append("short single-paper lookup")

    if scope_type == "paper" or scope_paper_count == 1:
        score -= 0.15
        signals.append("single-paper scope")

    score = max(0.0, min(1.0, round(score, 2)))

    if mh_hits or score >= 0.6:
        return RoutingDecision(
            strategy="adaptive_graphrag",
            complexity_score=score,
            rationale=(
                "Selected Adaptive GraphRAG because the query asks for cross-paper relationships, "
                "comparisons, or multi-hop evidence."
            ),
            signals=signals,
        )
    if hyb_hits or score >= 0.25:
        return RoutingDecision(
            strategy="hybrid",
            complexity_score=score,
            rationale=(
                "Selected Hybrid (BM25 + Vector) retrieval to balance exact technical terminology "
                "with conceptual similarity."
            ),
            signals=signals,
        )
    return RoutingDecision(
        strategy="vector",
        complexity_score=score,
        rationale=(
            "Selected lightweight Vector retrieval for a straightforward lookup query to minimize "
            "latency and traversal cost."
        ),
        signals=signals or ["simple factual phrasing"],
    )


def rerank_hits(question: str, hits: list[ChunkSearchHit], top_k: int = 6) -> list[ChunkSearchHit]:
    """Deterministic lightweight reranker (coverage + phrase proximity + academic section boost).

    Swappable for a Hugging Face CrossEncoder when neural reranking packages are enabled.
    """
    if not hits:
        return []
    q_low = question.lower().strip()
    q_terms = {t for t in _WORD_RE.findall(q_low) if len(t) >= 3}

    rescored: list[tuple[float, ChunkSearchHit]] = []
    seen_hashes: set[str] = set()
    for hit in hits:
        dedup_key = hit.content.strip().lower()[:140]
        if dedup_key in seen_hashes:
            continue
        seen_hashes.add(dedup_key)

        c_low = hit.content.lower()
        c_terms = set(_WORD_RE.findall(c_low))
        coverage = (len(q_terms & c_terms) / len(q_terms)) if q_terms else 0.0
        phrase_boost = 0.25 if len(q_low) >= 8 and q_low in c_low else 0.0
        sec_low = (hit.section_heading or "").lower()
        section_boost = 0.1 if any(s in sec_low for s in _KEY_SECTIONS) else 0.0

        combined = hit.score + (coverage * 1.8) + (phrase_boost * 2.0) + section_boost
        hit.score = round(combined, 2)
        rescored.append((combined, hit))

    rescored.sort(key=lambda pair: pair[0], reverse=True)
    return [h for _, h in rescored[:top_k]]


def _execute_strategy(
    db: Session,
    owner_id: str,
    question: str,
    strategy: RetrievalStrategy,
    project_id: str | None = None,
    paper_ids: list[str] | None = None,
    top_k: int = 8,
) -> tuple[list[ChunkSearchHit], list[GraphPathEvidence]]:
    graph_paths: list[GraphPathEvidence] = []
    target_paper_ids = list(paper_ids) if paper_ids else None

    if strategy == "adaptive_graphrag":
        graph_paths, graph_paper_ids = find_multi_hop_context(
            db=db, owner_id=owner_id, query=question, max_hops=2, max_paths=10
        )
        # Retrieve hybrid passages across user scope + graph-linked papers
        hits = search_user_chunks(
            db=db,
            owner_id=owner_id,
            query=question,
            project_id=project_id if not target_paper_ids else None,
            paper_ids=target_paper_ids,
            mode="hybrid",
            top_k=max(top_k, 10),
        )
        if graph_paper_ids and not target_paper_ids and len(hits) < top_k:
            extra = search_user_chunks(
                db=db,
                owner_id=owner_id,
                query=question,
                paper_ids=graph_paper_ids,
                mode="hybrid",
                top_k=6,
            )
            by_id = {h.chunk_id: h for h in hits}
            for e in extra:
                by_id.setdefault(e.chunk_id, e)
            hits = list(by_id.values())
        return hits, graph_paths

    search_mode = "vector" if strategy == "vector" else "hybrid"
    hits = search_user_chunks(
        db=db,
        owner_id=owner_id,
        query=question,
        project_id=project_id if not target_paper_ids else None,
        paper_ids=target_paper_ids,
        mode=search_mode,
        top_k=top_k,
    )
    return hits, graph_paths


def run_adaptive_retrieval(
    db: Session,
    owner_id: str,
    question: str,
    requested_mode: str = "adaptive",
    scope_type: str = "library",
    project_id: str | None = None,
    paper_ids: list[str] | None = None,
    top_k: int = 6,
) -> AdaptiveRetrievalResult:
    """Run Adaptive GraphRAG with reranking and at most one strategy escalation."""
    if requested_mode in ("vector", "hybrid", "graph"):
        mapped: RetrievalStrategy = (
            "adaptive_graphrag" if requested_mode == "graph" else requested_mode  # type: ignore[assignment]
        )
        decision = RoutingDecision(
            strategy=mapped,
            complexity_score=0.0,
            rationale=f"Explicit user override: {requested_mode}.",
            signals=["manual_override"],
        )
        allow_escalation = False
    elif requested_mode == "keyword":
        hits = search_user_chunks(
            db=db,
            owner_id=owner_id,
            query=question,
            project_id=project_id if not paper_ids else None,
            paper_ids=paper_ids,
            mode="keyword",
            top_k=top_k * 2,
        )
        reranked = rerank_hits(question, hits, top_k=top_k)
        return AdaptiveRetrievalResult(
            hits=reranked,
            graph_paths=[],
            initial_strategy="hybrid",
            final_strategy="hybrid",
            strategy_rationale="Explicit user override: keyword (BM25).",
            escalated=False,
            candidate_count=len(hits),
            evidence_status=assess_evidence_status(reranked),
            signals=["manual_override"],
        )
    else:
        decision = classify_query_complexity(
            question=question,
            scope_type=scope_type,
            scope_paper_count=len(paper_ids) if paper_ids else 0,
        )
        allow_escalation = True

    initial_strategy = decision.strategy
    final_strategy = initial_strategy
    escalated = False

    hits, graph_paths = _execute_strategy(
        db=db,
        owner_id=owner_id,
        question=question,
        strategy=initial_strategy,
        project_id=project_id,
        paper_ids=paper_ids,
        top_k=top_k * 2,
    )
    candidate_count = len(hits)
    reranked = rerank_hits(question, hits, top_k=top_k)
    status = assess_evidence_status(reranked)

    # Single automatic escalation when evidence coverage is insufficient
    if allow_escalation and status == "insufficient":
        next_strategy: RetrievalStrategy | None = None
        if initial_strategy == "vector":
            next_strategy = "hybrid"
        elif initial_strategy == "hybrid":
            next_strategy = "adaptive_graphrag"

        if next_strategy is not None:
            escalated = True
            final_strategy = next_strategy
            hits2, paths2 = _execute_strategy(
                db=db,
                owner_id=owner_id,
                question=question,
                strategy=next_strategy,
                project_id=project_id,
                paper_ids=paper_ids,
                top_k=top_k * 2,
            )
            candidate_count = max(candidate_count, len(hits2))
            reranked = rerank_hits(question, hits2, top_k=top_k)
            graph_paths = paths2
            status = assess_evidence_status(reranked)

    rationale = decision.rationale
    if escalated:
        rationale += f" Escalated {initial_strategy} -> {final_strategy} due to low coverage."

    return AdaptiveRetrievalResult(
        hits=reranked,
        graph_paths=graph_paths,
        initial_strategy=initial_strategy,
        final_strategy=final_strategy,
        strategy_rationale=rationale,
        escalated=escalated,
        candidate_count=candidate_count,
        evidence_status=status,
        signals=decision.signals,
    )
