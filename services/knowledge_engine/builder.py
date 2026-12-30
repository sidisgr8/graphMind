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
    node_id: str | None = None,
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
        id=node_id,
        owner_scope=owner_scope,
        node_type=node_type,
        canonical_key=canonical_key,
        label=label,
        year=year,
        paper_id=paper_id,
        properties_json=json.dumps(properties) if properties else None,
    ) if node_id else GraphNode(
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


def _load_props(raw: str | None) -> dict[str, object]:
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        return {}


def rebuild_user_graph(db: Session, owner_id: str) -> dict[str, int]:
    """Deterministically rebuild extracted nodes/edges while preserving user edits & positions."""
    existing_nodes = db.query(GraphNode).filter(GraphNode.owner_scope == owner_id).all()
    existing_edges = db.query(GraphEdge).filter(GraphEdge.owner_scope == owner_id).all()

    node_key_by_id: dict[str, tuple[str, str]] = {}
    saved_user_props: dict[tuple[str, str], dict[str, object]] = {}
    manual_nodes_snapshot: list[dict[str, object]] = []

    for node in existing_nodes:
        ckey = (node.node_type, node.canonical_key)
        node_key_by_id[node.id] = ckey
        props = _load_props(node.properties_json)
        kept: dict[str, object] = {}
        for k in ("x", "y", "w", "note", "edited", "project_id", "manual"):
            if k in props and props[k] is not None:
                kept[k] = props[k]
        if kept:
            saved_user_props[ckey] = kept
        if props.get("manual"):
            manual_nodes_snapshot.append(
                {
                    "id": node.id,
                    "node_type": node.node_type,
                    "canonical_key": node.canonical_key,
                    "label": node.label,
                    "year": node.year,
                    "paper_id": node.paper_id,
                    "properties": props,
                }
            )

    manual_edges_snapshot: list[dict[str, object]] = []
    for edge in existing_edges:
        if edge.extraction_method != "manual":
            continue
        src_key = node_key_by_id.get(edge.source_node_id)
        tgt_key = node_key_by_id.get(edge.target_node_id)
        if src_key and tgt_key:
            manual_edges_snapshot.append(
                {
                    "src_key": src_key,
                    "tgt_key": tgt_key,
                    "relation_type": edge.relation_type,
                    "source_paper_id": edge.source_paper_id,
                    "page_ref": edge.page_ref,
                    "evidence_snippet": edge.evidence_snippet,
                    "confidence": edge.confidence,
                }
            )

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
    valid_paper_ids = set(paper_ids)

    node_cache: dict[tuple[str, str], GraphNode] = {}
    edge_count = 0
    seen_edges: set[tuple[str, str, str, str]] = set()

    if paper_ids:
        papers = (
            db.query(ResearchPaper)
            .options(joinedload(ResearchPaper.authors))
            .filter(ResearchPaper.id.in_(paper_ids))
            .all()
        )
        metas = db.query(PaperMetadata).filter(PaperMetadata.paper_id.in_(paper_ids)).all()
        meta_by_paper = {m.paper_id: m for m in metas}

        for paper in papers:
            ext_nodes, ext_edges = extract_paper_graph(paper, meta_by_paper.get(paper.id))
            for n in ext_nodes:
                ckey = (n.node_type, n.canonical_key)
                if ckey not in node_cache:
                    merged_props: dict[str, object] = dict(n.properties or {})
                    if ckey in saved_user_props:
                        merged_props.update(saved_user_props[ckey])
                    node_cache[ckey] = _upsert_node(
                        db,
                        owner_scope=owner_id,
                        node_type=n.node_type,
                        canonical_key=n.canonical_key,
                        label=n.label,
                        year=n.year,
                        paper_id=n.paper_id,
                        properties=merged_props or None,
                    )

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

    # Restore user-created manual nodes and custom edges
    for mn in manual_nodes_snapshot:
        ckey = (str(mn["node_type"]), str(mn["canonical_key"]))
        if ckey not in node_cache:
            pid = mn["paper_id"] if mn["paper_id"] in valid_paper_ids else None
            node_cache[ckey] = _upsert_node(
                db,
                owner_scope=owner_id,
                node_type=ckey[0],
                canonical_key=ckey[1],
                label=str(mn["label"]),
                year=mn["year"] if isinstance(mn["year"], int) else None,
                paper_id=pid if isinstance(pid, str) else None,
                properties=mn["properties"] if isinstance(mn["properties"], dict) else None,
                node_id=str(mn["id"]) if mn.get("id") else None,
            )

    for me in manual_edges_snapshot:
        src = node_cache.get(me["src_key"])  # type: ignore[arg-type]
        tgt = node_cache.get(me["tgt_key"])  # type: ignore[arg-type]
        spid = str(me["source_paper_id"])
        if src is None or tgt is None or spid not in valid_paper_ids:
            continue
        rel = str(me["relation_type"])
        ekey = (src.id, tgt.id, rel, spid)
        if ekey in seen_edges:
            continue
        seen_edges.add(ekey)
        db.add(
            GraphEdge(
                owner_scope=owner_id,
                source_node_id=src.id,
                target_node_id=tgt.id,
                relation_type=rel,
                source_paper_id=spid,
                page_ref=me["page_ref"] if isinstance(me["page_ref"], int) else None,
                evidence_snippet=(
                    str(me["evidence_snippet"])[:420] if me["evidence_snippet"] else None
                ),
                confidence=(
                    float(me["confidence"])
                    if isinstance(me["confidence"], (int, float))
                    else 1.0
                ),
                extraction_method="manual",
            )
        )
        edge_count += 1

    db.commit()
    return {"papers": len(paper_ids), "nodes": len(node_cache), "edges": edge_count}
