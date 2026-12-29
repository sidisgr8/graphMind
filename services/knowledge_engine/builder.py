"""Idempotent knowledge graph builder syncing user library papers into GraphNode/GraphEdge."""

import json

from sqlalchemy.orm import Session, joinedload

from services.api.models.document import PaperMetadata
from services.api.models.graph import GraphEdge, GraphNode
from services.api.models.research import ProjectPaper, ResearchPaper
from services.knowledge_engine.extractor import extract_paper_graph


def _upsert_node(
    db: Session,
    owner_scope: str,
    node_type: str,
    canonical_key: str,
    label: str,
    year: int | None = None,
    paper_id: str | None = None,
    properties: dict[str, object] | None = None,
) -> GraphNode:
    existing = (
        db.query(GraphNode)
        .filter(
            GraphNode.owner_scope == owner_scope,
            GraphNode.node_type == node_type,
            GraphNode.canonical_key == canonical_key,
        )
        .first()
    )
    if existing is not None:
        if year is not None and existing.year is None:
            existing.year = year
        return existing

    node = GraphNode(
        owner_scope=owner_scope,
        node_type=node_type,
        canonical_key=canonical_key,
        label=label,
        year=year,
        paper_id=paper_id,
        properties_json=json.dumps(properties) if properties else None,
    )
    db.add(node)
    db.flush()
    return node


def rebuild_user_graph(db: Session, owner_id: str) -> dict[str, int]:
    """Deterministically rebuild a user's knowledge graph from their current research library."""
    db.query(GraphEdge).filter(GraphEdge.owner_scope == owner_id).delete()
    db.query(GraphNode).filter(GraphNode.owner_scope == owner_id).delete()
    db.flush()

    paper_ids = [
        row[0]
        for row in db.query(ProjectPaper.paper_id)
        .filter(ProjectPaper.owner_id == owner_id)
        .distinct()
        .all()
    ]
    if not paper_ids:
        db.commit()
        return {"papers": 0, "nodes": 0, "edges": 0}

    papers = (
        db.query(ResearchPaper)
        .options(joinedload(ResearchPaper.authors))
        .filter(ResearchPaper.id.in_(paper_ids))
        .all()
    )
    metas = db.query(PaperMetadata).filter(PaperMetadata.paper_id.in_(paper_ids)).all()
    meta_by_paper = {m.paper_id: m for m in metas}

    node_cache: dict[tuple[str, str], GraphNode] = {}
    edge_count = 0

    for paper in papers:
        ext_nodes, ext_edges = extract_paper_graph(paper, meta_by_paper.get(paper.id))
        for n in ext_nodes:
            ckey = (n.node_type, n.canonical_key)
            if ckey not in node_cache:
                node_cache[ckey] = _upsert_node(
                    db,
                    owner_scope=owner_id,
                    node_type=n.node_type,
                    canonical_key=n.canonical_key,
                    label=n.label,
                    year=n.year,
                    paper_id=n.paper_id,
                    properties=n.properties,
                )

        seen_edges: set[tuple[str, str, str, str]] = set()
        for e in ext_edges:
            src = node_cache.get((e.source_type, e.source_key))
            tgt = node_cache.get((e.target_type, e.target_key))
            if src is None or tgt is None:
                continue
            ekey = (src.id, tgt.id, e.relation_type, e.source_paper_id)
            if ekey in seen_edges:
                continue
            seen_edges.add(ekey)
            db.add(
                GraphEdge(
                    owner_scope=owner_id,
                    source_node_id=src.id,
                    target_node_id=tgt.id,
                    relation_type=e.relation_type,
                    source_paper_id=e.source_paper_id,
                    page_ref=e.page_ref,
                    evidence_snippet=e.evidence_snippet[:420] if e.evidence_snippet else None,
                    confidence=e.confidence,
                    extraction_method=e.extraction_method,
                )
            )
            edge_count += 1

    db.commit()
    return {"papers": len(papers), "nodes": len(node_cache), "edges": edge_count}
