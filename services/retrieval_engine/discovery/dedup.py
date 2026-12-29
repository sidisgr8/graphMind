"""Deterministic deduplication and metadata merging across scholarly providers."""

from difflib import SequenceMatcher

from services.retrieval_engine.discovery.base import (
    normalize_arxiv_id,
    normalize_doi,
    normalize_title,
)
from services.retrieval_engine.discovery.models import DiscoveredPaper


def _merge_paper(target: DiscoveredPaper, incoming: DiscoveredPaper) -> DiscoveredPaper:
    """Merge richer scholarly fields from incoming duplicate into target record."""
    if not target.abstract or (
        incoming.abstract and len(incoming.abstract) > len(target.abstract)
    ):
        target.abstract = incoming.abstract

    if len(incoming.authors) > len(target.authors):
        target.authors = incoming.authors

    if target.publication_year is None and incoming.publication_year is not None:
        target.publication_year = incoming.publication_year
    if not target.publication_date and incoming.publication_date:
        target.publication_date = incoming.publication_date
    if (
        (not target.venue or target.venue == "arXiv")
        and incoming.venue
        and incoming.venue != "arXiv"
    ):
        target.venue = incoming.venue

    if not target.doi and incoming.doi:
        target.doi = incoming.doi
    if not target.openalex_id and incoming.openalex_id:
        target.openalex_id = incoming.openalex_id
    if not target.semantic_scholar_id and incoming.semantic_scholar_id:
        target.semantic_scholar_id = incoming.semantic_scholar_id
    if not target.arxiv_id and incoming.arxiv_id:
        target.arxiv_id = incoming.arxiv_id

    if incoming.citation_count is not None and (
        target.citation_count is None or incoming.citation_count > target.citation_count
    ):
        target.citation_count = incoming.citation_count
        target.citation_source = incoming.citation_source

    if incoming.is_open_access:
        target.is_open_access = True
    if not target.open_access_pdf_url and incoming.open_access_pdf_url:
        target.open_access_pdf_url = incoming.open_access_pdf_url
    if not target.external_url and incoming.external_url:
        target.external_url = incoming.external_url

    seen_topics = {t.lower() for t in target.topics}
    for topic in incoming.topics:
        if topic.lower() not in seen_topics:
            target.topics.append(topic)
            seen_topics.add(topic.lower())

    for src in incoming.sources:
        if src not in target.sources:
            target.sources.append(src)

    return target


def deduplicate_papers(papers: list[DiscoveredPaper]) -> list[DiscoveredPaper]:
    """Deduplicate papers using DOI -> provider ID -> normalized title (+ year) match."""
    unique: list[DiscoveredPaper] = []
    by_doi: dict[str, int] = {}
    by_oa: dict[str, int] = {}
    by_s2: dict[str, int] = {}
    by_arxiv: dict[str, int] = {}
    norm_titles: list[tuple[str, int | None]] = []

    for raw_paper in papers:
        paper = raw_paper.model_copy(deep=True)
        doi = normalize_doi(paper.doi)
        paper.doi = doi
        arxiv_id = normalize_arxiv_id(paper.arxiv_id)
        paper.arxiv_id = arxiv_id
        ntitle = normalize_title(paper.title)

        match_idx: int | None = None
        if doi and doi in by_doi:
            match_idx = by_doi[doi]
        elif paper.openalex_id and paper.openalex_id in by_oa:
            match_idx = by_oa[paper.openalex_id]
        elif paper.semantic_scholar_id and paper.semantic_scholar_id in by_s2:
            match_idx = by_s2[paper.semantic_scholar_id]
        elif arxiv_id and arxiv_id in by_arxiv:
            match_idx = by_arxiv[arxiv_id]
        elif ntitle:
            for idx, (existing_title, existing_year) in enumerate(norm_titles):
                if (
                    existing_year is not None
                    and paper.publication_year is not None
                    and abs(existing_year - paper.publication_year) > 1
                ):
                    continue
                if ntitle == existing_title or (
                    len(ntitle) >= 18
                    and len(existing_title) >= 18
                    and SequenceMatcher(None, ntitle, existing_title).ratio() >= 0.91
                ):
                    match_idx = idx
                    break

        if match_idx is not None:
            merged = _merge_paper(unique[match_idx], paper)
            if merged.doi:
                by_doi[merged.doi] = match_idx
            if merged.openalex_id:
                by_oa[merged.openalex_id] = match_idx
            if merged.semantic_scholar_id:
                by_s2[merged.semantic_scholar_id] = match_idx
            if merged.arxiv_id:
                by_arxiv[merged.arxiv_id] = match_idx
            continue

        idx = len(unique)
        unique.append(paper)
        norm_titles.append((ntitle, paper.publication_year))
        if doi:
            by_doi[doi] = idx
        if paper.openalex_id:
            by_oa[paper.openalex_id] = idx
        if paper.semantic_scholar_id:
            by_s2[paper.semantic_scholar_id] = idx
        if arxiv_id:
            by_arxiv[arxiv_id] = idx

    return unique
