"""Phase 9 IR, discovery, RAG grounding, and agent evaluation metrics."""

import math
from dataclasses import dataclass


def precision_at_k(ranked_ids: list[str], relevant_ids: set[str], k: int) -> float:
    if k <= 0:
        return 0.0
    top_k = ranked_ids[:k]
    if not top_k:
        return 0.0
    hits = sum(1 for item in top_k if item in relevant_ids)
    return hits / k


def recall_at_k(ranked_ids: list[str], relevant_ids: set[str], k: int) -> float:
    if not relevant_ids or k <= 0:
        return 0.0
    top_k = ranked_ids[:k]
    hits = sum(1 for item in top_k if item in relevant_ids)
    return hits / len(relevant_ids)


def mean_reciprocal_rank(ranked_ids: list[str], relevant_ids: set[str]) -> float:
    for idx, item in enumerate(ranked_ids, start=1):
        if item in relevant_ids:
            return 1.0 / idx
    return 0.0


def ndcg_at_k(ranked_ids: list[str], relevance_gains: dict[str, float], k: int) -> float:
    if k <= 0 or not relevance_gains:
        return 0.0
    dcg = 0.0
    for idx, item in enumerate(ranked_ids[:k], start=1):
        gain = relevance_gains.get(item, 0.0)
        if gain > 0:
            dcg += (2.0**gain - 1.0) / math.log2(idx + 1)

    ideal_gains = sorted((g for g in relevance_gains.values() if g > 0), reverse=True)[:k]
    idcg = sum((2.0**g - 1.0) / math.log2(idx + 1) for idx, g in enumerate(ideal_gains, start=1))
    return (dcg / idcg) if idcg > 0 else 0.0


def citation_precision(verified_count: int, total_claimed_count: int) -> float:
    if total_claimed_count <= 0:
        return 1.0 if verified_count == 0 else 0.0
    return max(0.0, min(1.0, verified_count / total_claimed_count))


def unsupported_claim_rate(claim_statuses: list[str]) -> float:
    if not claim_statuses:
        return 0.0
    unsupported = sum(1 for s in claim_statuses if s == "unsupported")
    return unsupported / len(claim_statuses)


@dataclass
class QueryEvalResult:
    strategy: str
    query: str
    recall_at_3: float
    mrr: float
    ndcg_at_3: float
    latency_ms: float
    selected_strategy: str
    graph_paths_count: int = 0
