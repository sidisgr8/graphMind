"""Explainable hybrid relevance ranker (Okapi BM25 + title match + recency).

Keeps real academic citation counts strictly separate from internal relevance scores.
"""

import math
import re
from collections import Counter
from datetime import UTC, datetime

from services.retrieval_engine.discovery.models import (
    DiscoveredPaper,
    RelevanceBreakdown,
    SearchFilters,
)

_TOKEN_RE = re.compile(r"[a-z0-9]{2,}")
_STOPWORDS = frozenset(
    {
        "the",
        "and",
        "for",
        "with",
        "that",
        "this",
        "from",
        "are",
        "was",
        "were",
        "been",
        "have",
        "has",
        "into",
        "using",
        "based",
        "towards",
        "about",
        "over",
        "under",
        "between",
        "through",
        "via",
    }
)


def _tokenize(text: str) -> list[str]:
    return [t for t in _TOKEN_RE.findall(text.lower()) if t not in _STOPWORDS]


def _bm25_scores(query_tokens: list[str], docs: list[list[str]]) -> list[float]:
    if not docs or not query_tokens:
        return [0.0] * len(docs)

    k1 = 1.5
    b = 0.75
    n_docs = len(docs)
    avgdl = sum(len(d) for d in docs) / max(n_docs, 1)

    df: Counter[str] = Counter()
    for doc in docs:
        for term in set(doc):
            df[term] += 1

    scores: list[float] = []
    for doc in docs:
        dl = len(doc)
        tf = Counter(doc)
        score = 0.0
        for qterm in query_tokens:
            freq = tf.get(qterm, 0)
            if freq == 0:
                continue
            idf = math.log(1.0 + (n_docs - df[qterm] + 0.5) / (df[qterm] + 0.5))
            denom = freq + k1 * (1.0 - b + b * (dl / max(avgdl, 1.0)))
            score += idf * (freq * (k1 + 1.0)) / denom
        scores.append(score)
    return scores


def rank_papers(papers: list[DiscoveredPaper], filters: SearchFilters) -> list[DiscoveredPaper]:
    if not papers:
        return []

    query_text = filters.query
    if filters.research_question:
        query_text = f"{query_text} {filters.research_question}"
    query_tokens = _tokenize(query_text)
    unique_query_terms = set(query_tokens)

    # Apply optional client-side filters that some providers do not support natively
    filtered: list[DiscoveredPaper] = []
    for paper in papers:
        if filters.open_access_only and not paper.is_open_access:
            continue
        if filters.author:
            needle = filters.author.lower()
            if not any(needle in a.name.lower() for a in paper.authors):
                continue
        if filters.venue:
            needle = filters.venue.lower()
            if not paper.venue or needle not in paper.venue.lower():
                continue
        if (
            filters.year_from
            and paper.publication_year
            and paper.publication_year < filters.year_from
        ):
            continue
        if (
            filters.year_to
            and paper.publication_year
            and paper.publication_year > filters.year_to
        ):
            continue
        filtered.append(paper)

    if not filtered:
        return []

    # Weight title tokens higher by repeating title twice in the BM25 document representation
    corpus = [
        _tokenize(f"{p.title} {p.title} {p.abstract or ''} {' '.join(p.topics)}")
        for p in filtered
    ]
    raw_bm25 = _bm25_scores(query_tokens, corpus)
    max_bm25 = max(raw_bm25) if raw_bm25 else 0.0
    max_log_cites = max((math.log1p(max(0, p.citation_count or 0)) for p in filtered), default=0.0)
    current_year = datetime.now(UTC).year

    for paper, bm25 in zip(filtered, raw_bm25, strict=True):
        norm_bm25 = (bm25 / max_bm25) if max_bm25 > 0 else 0.0

        title_tokens = set(_tokenize(paper.title))
        title_match = (
            len(unique_query_terms & title_tokens) / len(unique_query_terms)
            if unique_query_terms
            else 0.0
        )

        if paper.publication_year is not None:
            age = max(0, current_year - paper.publication_year)
            recency = math.exp(-age / 10.0)
        else:
            recency = 0.2

        cite_norm = (
            math.log1p(max(0, paper.citation_count or 0)) / max_log_cites
            if max_log_cites > 0 and paper.citation_count is not None
            else 0.0
        )

        has_abstract_bonus = 0.05 if paper.abstract else 0.0
        combined = min(
            1.0,
            0.48 * norm_bm25
            + 0.27 * title_match
            + 0.12 * cite_norm
            + 0.08 * recency
            + has_abstract_bonus,
        )

        reasons: list[str] = []
        if title_match >= 0.5:
            reasons.append("Strong title match")
        elif title_match >= 0.2:
            reasons.append("Partial title match")
        if norm_bm25 >= 0.7:
            reasons.append("Strong abstract & topic match")
        elif norm_bm25 >= 0.35:
            reasons.append("Relevant abstract match")
        if paper.citation_count and paper.citation_count >= 50:
            reasons.append("Highly cited paper")
        if paper.publication_year and current_year - paper.publication_year <= 2:
            reasons.append("Recent publication")
        if len(paper.sources) > 1:
            reasons.append(f"Confirmed across {len(paper.sources)} providers")
        pdf_url = (paper.open_access_pdf_url or "").lower()
        if paper.is_open_access and (".pdf" in pdf_url or "arxiv.org/pdf" in pdf_url):
            reasons.append("Direct PDF available")
        if not reasons:
            reasons.append("Matched scholarly index query")

        paper.relevance = RelevanceBreakdown(
            score=round(combined * 100.0, 1),
            bm25_score=round(bm25, 3),
            title_match_ratio=round(title_match, 3),
            recency_score=round(recency, 3),
            reasons=reasons,
        )

    if filters.sort_by == "recency":
        filtered.sort(
            key=lambda p: (
                p.publication_year or 0,
                p.publication_date or "",
                p.relevance.score if p.relevance else 0.0,
            ),
            reverse=True,
        )
    elif filters.sort_by == "citations":
        filtered.sort(
            key=lambda p: (
                p.citation_count if p.citation_count is not None else -1,
                p.relevance.score if p.relevance else 0.0,
            ),
            reverse=True,
        )
    else:
        filtered.sort(
            key=lambda p: (
                p.relevance.score if p.relevance else 0.0,
                p.citation_count or 0,
            ),
            reverse=True,
        )

    return filtered[: filters.max_results]
