"""Hybrid chunk search index (BM25 lexical + dense cosine vector + Reciprocal Rank Fusion).

Enforces strict owner_id scoping on every query. Azure AI Search implements the same contract.
"""

import json
import math
import re
from collections import Counter
from dataclasses import dataclass

from sqlalchemy.orm import Session

from services.api.models.document import DocumentChunk
from services.api.models.research import ProjectPaper, ResearchPaper
from services.retrieval_engine.indexing.embeddings import (
    EmbeddingProvider,
    build_embedding_provider,
    cosine_similarity,
)

_TOK_RE = re.compile(r"[a-z0-9]{2,}")


@dataclass
class ChunkSearchHit:
    chunk_id: str
    paper_id: str
    paper_title: str
    section_heading: str | None
    page_start: int
    page_end: int
    content: str
    score: float
    bm25_score: float
    vector_score: float
    retrieval_sources: list[str]


def _bm25_rank(query: str, chunks: list[DocumentChunk]) -> dict[str, float]:
    q_terms = _TOK_RE.findall(query.lower())
    if not q_terms or not chunks:
        return {}
    docs = [_TOK_RE.findall(c.content.lower()) for c in chunks]
    n_docs = len(docs)
    avgdl = sum(len(d) for d in docs) / max(n_docs, 1)
    df: Counter[str] = Counter()
    for d in docs:
        for t in set(d):
            df[t] += 1

    k1 = 1.5
    b = 0.75
    scores: dict[str, float] = {}
    for chunk, doc in zip(chunks, docs, strict=True):
        tf = Counter(doc)
        dl = len(doc)
        s = 0.0
        for term in q_terms:
            freq = tf.get(term, 0)
            if freq == 0:
                continue
            idf = math.log(1.0 + (n_docs - df[term] + 0.5) / (df[term] + 0.5))
            s += idf * (freq * (k1 + 1.0)) / (freq + k1 * (1.0 - b + b * dl / max(avgdl, 1.0)))
        if s > 0:
            scores[chunk.id] = s
    return scores


def search_user_chunks(
    db: Session,
    owner_id: str,
    query: str,
    project_id: str | None = None,
    paper_ids: list[str] | None = None,
    mode: str = "hybrid",
    top_k: int = 8,
    embedding_provider: EmbeddingProvider | None = None,
) -> list[ChunkSearchHit]:
    """Search indexed document chunks strictly within the current user's authorized scope."""
    q = (
        db.query(DocumentChunk, ResearchPaper.title)
        .join(ResearchPaper, DocumentChunk.paper_id == ResearchPaper.id)
        .filter(DocumentChunk.owner_id == owner_id)
    )
    if paper_ids:
        q = q.filter(DocumentChunk.paper_id.in_(paper_ids))
    if project_id:
        proj_paper_ids = (
            db.query(ProjectPaper.paper_id)
            .filter(ProjectPaper.owner_id == owner_id, ProjectPaper.project_id == project_id)
            .subquery()
        )
        q = q.filter(DocumentChunk.paper_id.in_(proj_paper_ids))

    rows = q.all()
    chunks = [r[0] for r in rows]
    titles = {r[0].id: r[1] for r in rows}

    # Include imported papers' real titles + abstracts as fallback evidence when no PDF chunks exist
    chunked_paper_ids = {c.paper_id for c in chunks}
    lp_q = (
        db.query(ResearchPaper)
        .join(ProjectPaper, ProjectPaper.paper_id == ResearchPaper.id)
        .filter(ProjectPaper.owner_id == owner_id)
    )
    if project_id:
        lp_q = lp_q.filter(ProjectPaper.project_id == project_id)
    if paper_ids:
        lp_q = lp_q.filter(ResearchPaper.id.in_(paper_ids))

    virtual_chunks: list[DocumentChunk] = []
    seen_papers: set[str] = set()
    for paper in lp_q.all():
        if paper.id in chunked_paper_ids or paper.id in seen_papers:
            continue
        seen_papers.add(paper.id)
        parts = [paper.title]
        if paper.abstract:
            parts.append(paper.abstract)
        if paper.topics_json:
            try:
                topics = json.loads(paper.topics_json)
                if isinstance(topics, list) and topics:
                    parts.append("Topics: " + ", ".join(str(t) for t in topics[:6]))
            except json.JSONDecodeError:
                pass
        combined_text = "\n\n".join(p for p in parts if p).strip()
        if not combined_text:
            continue
        vchunk = DocumentChunk(
            id=f"abstract-{paper.id}",
            owner_id=owner_id,
            paper_id=paper.id,
            file_id="",
            chunk_index=0,
            section_heading="Abstract (metadata)",
            page_start=1,
            page_end=1,
            char_start=0,
            char_end=len(combined_text),
            content=combined_text,
            content_hash="",
            token_count=max(1, len(combined_text) // 4),
            embedding_model=None,
            embedding_json=None,
        )
        virtual_chunks.append(vchunk)
        titles[vchunk.id] = paper.title

    all_chunks = chunks + virtual_chunks
    if not all_chunks:
        return []

    bm25_scores: dict[str, float] = {}
    if mode in ("keyword", "hybrid"):
        bm25_scores = _bm25_rank(query, all_chunks)

    vector_scores: dict[str, float] = {}
    if mode in ("vector", "hybrid"):
        if embedding_provider is None:
            from services.api.core.config import get_settings

            s = get_settings()
            embedder = build_embedding_provider(
                provider=s.embedding_provider,
                model=s.embedding_model,
                api_key=s.embedding_api_key or s.llm_api_key,
                base_url=s.embedding_base_url or s.llm_base_url,
                azure_endpoint=s.azure_openai_endpoint,
                azure_api_key=s.azure_openai_api_key,
                azure_deployment=s.azure_openai_embedding_deployment,
                azure_api_version=s.azure_openai_api_version,
            )
        else:
            embedder = embedding_provider
        query_vec = embedder.embed_texts([query])[0]
        # Score stored embeddings for PDF chunks
        for chunk in chunks:
            if not chunk.embedding_json:
                continue
            try:
                vec = json.loads(chunk.embedding_json)
            except json.JSONDecodeError:
                continue
            sim = cosine_similarity(query_vec, vec)
            if sim > 0.0:
                vector_scores[chunk.id] = sim
        # Compute on-the-fly vectors for virtual abstract chunks
        if virtual_chunks:
            v_vecs = embedder.embed_texts([vc.content for vc in virtual_chunks])
            for vc, vec in zip(virtual_chunks, v_vecs, strict=True):
                sim = cosine_similarity(query_vec, vec)
                if sim > 0.0:
                    vector_scores[vc.id] = sim

    # Reciprocal Rank Fusion (k=60)
    rrf_k = 60.0
    fused: dict[str, float] = {}
    sources: dict[str, list[str]] = {}

    for rank, cid in enumerate(
        sorted(bm25_scores, key=lambda k: bm25_scores[k], reverse=True), start=1
    ):
        fused[cid] = fused.get(cid, 0.0) + 1.0 / (rrf_k + rank)
        sources.setdefault(cid, []).append("bm25")

    for rank, cid in enumerate(
        sorted(vector_scores, key=lambda k: vector_scores[k], reverse=True), start=1
    ):
        fused[cid] = fused.get(cid, 0.0) + 1.0 / (rrf_k + rank)
        sources.setdefault(cid, []).append("vector")

    by_id = {c.id: c for c in all_chunks}
    ranked_ids = sorted(fused, key=lambda cid: fused[cid], reverse=True)[:top_k]

    hits: list[ChunkSearchHit] = []
    for cid in ranked_ids:
        c = by_id[cid]
        hits.append(
            ChunkSearchHit(
                chunk_id=c.id,
                paper_id=c.paper_id,
                paper_title=titles[cid],
                section_heading=c.section_heading,
                page_start=c.page_start,
                page_end=c.page_end,
                content=c.content,
                score=round(fused[cid] * 100.0, 2),
                bm25_score=round(bm25_scores.get(cid, 0.0), 3),
                vector_score=round(vector_scores.get(cid, 0.0), 3),
                retrieval_sources=sources.get(cid, []),
            )
        )
    return hits
