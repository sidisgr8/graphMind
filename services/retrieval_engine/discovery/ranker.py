"""Explainable academic quality-weighted hybrid ranker (BM25F + Phrase + Citations + Venue).

Keeps real academic citation counts strictly separate from internal relevance scores, and
prevents short clickbait/no-venue blog posts from outranking peer-reviewed research.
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
_CLICKBAIT_RE = re.compile(
    r"\b(who would win|who would triumph|epic showdown|look no further|"
    r"exhilarating battle|attack power|top \d+ reasons|you won't believe)\b",
    re.IGNORECASE,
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


def _is_low_credibility(paper: DiscoveredPaper) -> bool:
    """Detect non-academic blog posts or promotional blurbs that sneak into open DOI feeds."""
    doi = (paper.doi or "").lower()
    if doi.startswith("10.59350/"):
        return True
    blob = f"{paper.title} {paper.abstract or ''}"
    if _CLICKBAIT_RE.search(blob):
        return True
    return False


def rank_papers(papers: list[DiscoveredPaper], filters: SearchFilters) -> list[DiscoveredPaper]:
    if not papers:
        return []

    query_text = filters.query.strip()
    query_phrase = query_text.lower()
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

    # Field-weighted BM25F corpus: title (3x), topics (1.5x -> 2x), abstract (1x)
    title_corpus = [_tokenize(p.title) for p in filtered]
    body_corpus = [_tokenize(f"{p.abstract or ''} {' '.join(p.topics)}") for p in filtered]
    raw_title_bm25 = _bm25_scores(query_tokens, title_corpus)
    raw_body_bm25 = _bm25_scores(query_tokens, body_corpus)

    bm25f = [
        3.0 * t + 1.0 * body for t, body in zip(raw_title_bm25, raw_body_bm25, strict=True)
    ]
    max_bm25f = max(bm25f) if bm25f else 0.0
    max_log_cites = max((math.log1p(max(0, p.citation_count or 0)) for p in filtered), default=0.0)
    current_year = datetime.now(UTC).year

    for paper, raw_score in zip(filtered, bm25f, strict=True):
        norm_bm25 = (raw_score / max_bm25f) if max_bm25f > 0 else 0.0

        # Term coverage across title + abstract (prevents 1-word clickbait titles dominating)
        title_tokens = set(_tokenize(paper.title))
        body_text = f"{paper.abstract or ''} {' '.join(paper.topics)}"
        all_tokens = title_tokens | set(_tokenize(body_text))
        title_match = (
            len(unique_query_terms & title_tokens) / len(unique_query_terms)
            if unique_query_terms
            else 0.0
        )
        coverage = (
            len(unique_query_terms & all_tokens) / len(unique_query_terms)
            if unique_query_terms
            else 0.0
        )

        # Exact multi-word phrase match bonus
        has_phrase = len(unique_query_terms) >= 2 and (
            query_phrase in paper.title.lower()
            or query_phrase in (paper.abstract or "").lower()
        )
        phrase_bonus = 0.08 if has_phrase else 0.0

        # Citation impact (real academic consensus, log-scaled)
        cites = paper.citation_count or 0
        cite_norm = (
            math.log1p(max(0, cites)) / max_log_cites
            if max_log_cites > 0 and paper.citation_count is not None
            else 0.0
        )

        # Gentle recency curve (~12y decay so seminal papers stay competitive)
        if paper.publication_year is not None:
            age = max(0, current_year - paper.publication_year)
            recency = math.exp(-age / 12.0)
        else:
            recency = 0.2

        # Scholarly credibility signals (venue, multi-index confirmation, abstract, authors)
        has_venue = bool(paper.venue and paper.venue.strip())
        is_arxiv = "arxiv" in paper.sources
        venue_score = 0.08 if (has_venue and not is_arxiv) else (0.04 if is_arxiv else 0.0)
        consensus_bonus = min(0.08, 0.04 * max(0, len(paper.sources) - 1))
        abstract_bonus = 0.04 if paper.abstract and len(paper.abstract) >= 120 else 0.0

        # Strong penalty for obvious blog posts or zero-credibility no-venue items
        credibility_penalty = 0.0
        low_cred = _is_low_credibility(paper)
        if low_cred:
            credibility_penalty = 0.42
        elif not has_venue and cites == 0 and not is_arxiv:
            credibility_penalty = 0.16

        combined = (
            0.34 * norm_bm25
            + 0.16 * coverage
            + 0.10 * title_match
            + 0.18 * cite_norm
            + 0.07 * recency
            + phrase_bonus
            + venue_score
            + consensus_bonus
            + abstract_bonus
            - credibility_penalty
        )
        combined = max(0.02, min(1.0, combined))

        reasons: list[str] = []
        if low_cred:
            reasons.append("Low scholarly credibility (possible blog/non-academic)")
        if has_phrase:
            reasons.append("Exact query phrase match")
        elif title_match >= 0.5:
            reasons.append("Strong title match")
        if norm_bm25 >= 0.65:
            reasons.append("High content relevance")
        elif coverage >= 0.65:
            reasons.append("Covers most query terms")
        if cites >= 100:
            reasons.append(f"Highly cited ({cites:,})")
        elif cites >= 20:
            reasons.append(f"Well cited ({cites:,})")
        if has_venue and not is_arxiv:
            reasons.append("Published journal/conference venue")
        if len(paper.sources) > 1:
            reasons.append(f"Confirmed across {len(paper.sources)} providers")
        if paper.publication_year and current_year - paper.publication_year <= 2:
            reasons.append("Recent publication")
        pdf_url = (paper.open_access_pdf_url or "").lower()
        if paper.is_open_access and (".pdf" in pdf_url or "arxiv.org/pdf" in pdf_url):
            reasons.append("Direct PDF available")
        if not has_venue and cites == 0 and not is_arxiv and not low_cred:
            reasons.append("No journal venue or citations yet")
        if not reasons:
            reasons.append("Matched scholarly index query")

        paper.relevance = RelevanceBreakdown(
            score=round(combined * 100.0, 1),
            bm25_score=round(raw_score, 3),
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
