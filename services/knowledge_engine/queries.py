"""Owner-scoped knowledge graph queries and entity-seeded multi-hop BFS traversal."""

import json
import re
from collections import deque

from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session

from services.api.models.graph import GraphEdge, GraphNode
from services.api.models.research import ProjectPaper

_TERM_RE = re.compile(r"[a-z0-9]{2,}")


class GraphNodeDTO(BaseModel):
    id: str
    node_type: str
    canonical_key: str
    label: str
    year: int | None = None
    paper_id: str | None = None
    properties: dict[str, object] = Field(default_factory=dict)


class GraphEdgeDTO(BaseModel):
    id: str
    source_node_id: str
    target_node_id: str
    relation_type: str
    source_paper_id: str
    page_ref: int | None = None
    evidence_snippet: str | None = None
    confidence: float
    extraction_method: str


class SubgraphResponse(BaseModel):
    nodes: list[GraphNodeDTO]
    edges: list[GraphEdgeDTO]
    truncated: bool = False


class GraphPathEvidence(BaseModel):
    summary: str
    source_paper_id: str
    page_ref: int | None = None
    evidence_snippet: str | None = None
    relation_type: str


def _node_dto(n: GraphNode) -> GraphNodeDTO:
    props: dict[str, object] = {}
    if n.properties_json:
        try:
            props = json.loads(n.properties_json)
        except json.JSONDecodeError:
            props = {}
    return GraphNodeDTO(
        id=n.id,
        node_type=n.node_type,
        canonical_key=n.canonical_key,
        label=n.label,
        year=n.year,
        paper_id=n.paper_id,
        properties=props,
    )


def _edge_dto(e: GraphEdge) -> GraphEdgeDTO:
    return GraphEdgeDTO(
        id=e.id,
        source_node_id=e.source_node_id,
        target_node_id=e.target_node_id,
        relation_type=e.relation_type,
        source_paper_id=e.source_paper_id,
        page_ref=e.page_ref,
        evidence_snippet=e.evidence_snippet,
        confidence=e.confidence,
        extraction_method=e.extraction_method,
    )


def _parse_props(raw: str | None) -> dict[str, object]:
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        return {}


def get_subgraph(
    db: Session,
    owner_id: str,
    project_id: str | None = None,
    node_types: list[str] | None = None,
    relation_types: list[str] | None = None,
    year_from: int | None = None,
    year_to: int | None = None,
    max_nodes: int = 80,
) -> SubgraphResponse:
    edge_q = db.query(GraphEdge).filter(GraphEdge.owner_scope == owner_id)
    proj_paper_ids: list[str] | None = None
    if project_id:
        proj_paper_ids = [
            r[0]
            for r in db.query(ProjectPaper.paper_id)
            .filter(ProjectPaper.owner_id == owner_id, ProjectPaper.project_id == project_id)
            .all()
        ]
        if proj_paper_ids:
            edge_q = edge_q.filter(GraphEdge.source_paper_id.in_(proj_paper_ids))
    if relation_types:
        edge_q = edge_q.filter(GraphEdge.relation_type.in_(relation_types))

    edges = [] if (project_id and not proj_paper_ids) else edge_q.limit(400).all()

    node_ids = {e.source_node_id for e in edges} | {e.target_node_id for e in edges}

    # Include standalone/manual nodes created by the user even before they have edges
    manual_nodes: list[GraphNode] = []
    if not relation_types:
        cand_q = db.query(GraphNode).filter(
            GraphNode.owner_scope == owner_id,
            GraphNode.properties_json.isnot(None),
        )
        if node_types:
            cand_q = cand_q.filter(GraphNode.node_type.in_(node_types))
        for cand in cand_q.all():
            if cand.id in node_ids:
                continue
            props = _parse_props(cand.properties_json)
            if not props.get("manual"):
                continue
            if project_id:
                cand_proj = props.get("project_id")
                if cand_proj and cand_proj != project_id:
                    continue
                if not cand_proj and not proj_paper_ids:
                    continue
            manual_nodes.append(cand)

    all_nodes: list[GraphNode] = []
    if node_ids:
        node_q = db.query(GraphNode).filter(
            GraphNode.owner_scope == owner_id, GraphNode.id.in_(node_ids)
        )
        if node_types:
            node_q = node_q.filter(GraphNode.node_type.in_(node_types))
        all_nodes.extend(node_q.all())
    all_nodes.extend(manual_nodes)

    if not all_nodes:
        return SubgraphResponse(nodes=[], edges=[])

    if year_from is not None or year_to is not None:
        filtered: list[GraphNode] = []
        for n in all_nodes:
            if n.node_type == "Paper" and n.year is not None:
                if year_from is not None and n.year < year_from:
                    continue
                if year_to is not None and n.year > year_to:
                    continue
            filtered.append(n)
        all_nodes = filtered

    truncated = len(all_nodes) > max_nodes
    selected_nodes = all_nodes[:max_nodes]
    selected_ids = {n.id for n in selected_nodes}
    selected_edges = [
        e for e in edges if e.source_node_id in selected_ids and e.target_node_id in selected_ids
    ]

    return SubgraphResponse(
        nodes=[_node_dto(n) for n in selected_nodes],
        edges=[_edge_dto(e) for e in selected_edges],
        truncated=truncated,
    )


def search_graph_nodes(
    db: Session,
    owner_id: str,
    query: str,
    node_types: list[str] | None = None,
    limit: int = 20,
) -> list[GraphNodeDTO]:
    term = f"%{query.strip()}%"
    q = db.query(GraphNode).filter(
        GraphNode.owner_scope == owner_id,
        or_(GraphNode.label.ilike(term), GraphNode.canonical_key.ilike(term)),
    )
    if node_types:
        q = q.filter(GraphNode.node_type.in_(node_types))
    return [_node_dto(n) for n in q.limit(limit).all()]


def get_neighbours(
    db: Session,
    owner_id: str,
    node_id: str,
    depth: int = 1,
    max_nodes: int = 60,
) -> SubgraphResponse:
    root = (
        db.query(GraphNode)
        .filter(GraphNode.id == node_id, GraphNode.owner_scope == owner_id)
        .first()
    )
    if root is None:
        return SubgraphResponse(nodes=[], edges=[])

    visited_nodes: set[str] = {root.id}
    collected_edges: dict[str, GraphEdge] = {}
    queue: deque[tuple[str, int]] = deque([(root.id, 0)])

    while queue and len(visited_nodes) < max_nodes:
        cur_id, cur_depth = queue.popleft()
        if cur_depth >= min(depth, 2):
            continue
        incident = (
            db.query(GraphEdge)
            .filter(
                GraphEdge.owner_scope == owner_id,
                or_(GraphEdge.source_node_id == cur_id, GraphEdge.target_node_id == cur_id),
            )
            .limit(40)
            .all()
        )
        for edge in incident:
            collected_edges[edge.id] = edge
            other = edge.target_node_id if edge.source_node_id == cur_id else edge.source_node_id
            if other not in visited_nodes and len(visited_nodes) < max_nodes:
                visited_nodes.add(other)
                queue.append((other, cur_depth + 1))

    nodes = (
        db.query(GraphNode)
        .filter(GraphNode.owner_scope == owner_id, GraphNode.id.in_(visited_nodes))
        .all()
    )
    return SubgraphResponse(
        nodes=[_node_dto(n) for n in nodes],
        edges=[_edge_dto(e) for e in collected_edges.values()],
    )


def find_multi_hop_context(
    db: Session,
    owner_id: str,
    query: str,
    max_hops: int = 2,
    max_paths: int = 12,
) -> tuple[list[GraphPathEvidence], list[str]]:
    """Entity-seeded BFS returning relational facts and related paper IDs for GraphRAG."""
    terms = [t for t in _TERM_RE.findall(query.lower()) if len(t) >= 3][:8]
    if not terms:
        return [], []

    candidates = db.query(GraphNode).filter(GraphNode.owner_scope == owner_id).all()
    seeds = [
        n
        for n in candidates
        if any(t in n.label.lower() or t in n.canonical_key for t in terms)
    ][:6]
    if not seeds:
        return [], []

    nodes_by_id = {n.id: n for n in candidates}
    visited: set[str] = {n.id for n in seeds}
    queue: deque[tuple[str, int]] = deque((n.id, 0) for n in seeds)
    paths: list[GraphPathEvidence] = []
    paper_ids: list[str] = []

    while queue and len(paths) < max_paths:
        cur_id, d = queue.popleft()
        if d >= max_hops:
            continue
        incident = (
            db.query(GraphEdge)
            .filter(
                GraphEdge.owner_scope == owner_id,
                or_(GraphEdge.source_node_id == cur_id, GraphEdge.target_node_id == cur_id),
            )
            .limit(15)
            .all()
        )
        for edge in incident:
            src = nodes_by_id.get(edge.source_node_id)
            tgt = nodes_by_id.get(edge.target_node_id)
            if not src or not tgt:
                continue
            summary = (
                f"({src.node_type}: {src.label}) -[{edge.relation_type}]-> "
                f"({tgt.node_type}: {tgt.label})"
            )
            paths.append(
                GraphPathEvidence(
                    summary=summary,
                    source_paper_id=edge.source_paper_id,
                    page_ref=edge.page_ref,
                    evidence_snippet=edge.evidence_snippet,
                    relation_type=edge.relation_type,
                )
            )
            if edge.source_paper_id not in paper_ids:
                paper_ids.append(edge.source_paper_id)
            nxt = edge.target_node_id if edge.source_node_id == cur_id else edge.source_node_id
            if nxt not in visited:
                visited.add(nxt)
                queue.append((nxt, d + 1))
            if len(paths) >= max_paths:
                break

    return paths, paper_ids
