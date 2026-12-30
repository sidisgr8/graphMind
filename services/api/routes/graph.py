"""Interactive knowledge graph REST endpoints (owner-scoped CRUD, positions, and provenance)."""

import json
import re
import uuid

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from services.api.core.database import get_db
from services.api.core.exceptions import AppError, ConflictError, NotFoundError
from services.api.deps import AuthContext, get_auth_context
from services.api.models.graph import GraphEdge, GraphNode
from services.api.models.research import ProjectPaper
from services.knowledge_engine.builder import rebuild_user_graph
from services.knowledge_engine.queries import (
    GraphEdgeDTO,
    GraphNodeDTO,
    SubgraphResponse,
    _edge_dto,
    _node_dto,
    get_neighbours,
    get_subgraph,
    search_graph_nodes,
)

router = APIRouter(prefix="/graph", tags=["graph"])

ALLOWED_NODE_TYPES = {
    "Paper",
    "Model",
    "Dataset",
    "Metric",
    "Topic",
    "Finding",
    "Limitation",
    "Author",
}

_REL_RE = re.compile(r"[^A-Z0-9_]+")
_KEY_RE = re.compile(r"[^a-z0-9]+")


def _slug_key(label: str) -> str:
    slug = _KEY_RE.sub("-", label.strip().lower()).strip("-")[:180]
    return slug or f"node-{uuid.uuid4().hex[:8]}"


def _normalize_relation(raw: str) -> str:
    cleaned = _REL_RE.sub("_", raw.strip().upper().replace(" ", "_").replace("-", "_")).strip("_")
    return cleaned[:40] or "RELATED_TO"


def _load_props(node: GraphNode) -> dict[str, object]:
    if not node.properties_json:
        return {}
    try:
        parsed = json.loads(node.properties_json)
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        return {}


def _save_props(node: GraphNode, props: dict[str, object]) -> None:
    node.properties_json = json.dumps(props) if props else None


class RebuildGraphResponse(BaseModel):
    papers: int
    nodes: int
    edges: int


class CreateNodeRequest(BaseModel):
    label: str = Field(min_length=1, max_length=260)
    node_type: str = Field(default="Topic")
    year: int | None = Field(default=None, ge=1800, le=2100)
    note: str | None = Field(default=None, max_length=2000)
    project_id: str | None = None
    paper_id: str | None = None
    x: float | None = None
    y: float | None = None
    w: float | None = Field(default=None, ge=180, le=560)


class UpdateNodeRequest(BaseModel):
    label: str | None = Field(default=None, min_length=1, max_length=260)
    node_type: str | None = None
    year: int | None = Field(default=None, ge=1800, le=2100)
    clear_year: bool = False
    note: str | None = Field(default=None, max_length=2000)
    x: float | None = None
    y: float | None = None
    w: float | None = Field(default=None, ge=180, le=560)


class NodePositionItem(BaseModel):
    id: str
    x: float
    y: float


class BatchPositionsRequest(BaseModel):
    positions: list[NodePositionItem] = Field(min_length=1, max_length=200)


class BatchPositionsResponse(BaseModel):
    updated: int


class ResetPositionsRequest(BaseModel):
    project_id: str | None = None


class CreateEdgeRequest(BaseModel):
    source_node_id: str
    target_node_id: str
    relation_type: str = Field(default="RELATED_TO", min_length=1, max_length=60)
    source_paper_id: str | None = None
    page_ref: int | None = Field(default=None, ge=1, le=5000)
    evidence_snippet: str | None = Field(default=None, max_length=420)
    confidence: float = Field(default=1.0, ge=0.0, le=1.0)


class UpdateEdgeRequest(BaseModel):
    relation_type: str | None = Field(default=None, min_length=1, max_length=60)
    page_ref: int | None = Field(default=None, ge=1, le=5000)
    clear_page_ref: bool = False
    evidence_snippet: str | None = Field(default=None, max_length=420)
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)


@router.post("/rebuild", response_model=RebuildGraphResponse)
def rebuild_graph(
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> RebuildGraphResponse:
    stats = rebuild_user_graph(db=db, owner_id=auth.user.id)
    return RebuildGraphResponse(**stats)


@router.get("", response_model=SubgraphResponse)
def read_graph(
    project_id: str | None = Query(default=None),
    node_types: str | None = Query(default=None, description="Comma-separated node types"),
    relation_types: str | None = Query(default=None, description="Comma-separated relations"),
    year_from: int | None = Query(default=None, ge=1800, le=2100),
    year_to: int | None = Query(default=None, ge=1800, le=2100),
    max_nodes: int = Query(default=80, ge=1, le=150),
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> SubgraphResponse:
    parsed_nodes = (
        [x.strip() for x in node_types.split(",") if x.strip()] if node_types else None
    )
    parsed_rels = (
        [x.strip() for x in relation_types.split(",") if x.strip()] if relation_types else None
    )
    return get_subgraph(
        db=db,
        owner_id=auth.user.id,
        project_id=project_id,
        node_types=parsed_nodes,
        relation_types=parsed_rels,
        year_from=year_from,
        year_to=year_to,
        max_nodes=max_nodes,
    )


@router.get("/search", response_model=list[GraphNodeDTO])
def search_graph(
    q: str = Query(min_length=1, max_length=120),
    node_types: str | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=60),
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> list[GraphNodeDTO]:
    parsed_nodes = (
        [x.strip() for x in node_types.split(",") if x.strip()] if node_types else None
    )
    return search_graph_nodes(
        db=db, owner_id=auth.user.id, query=q, node_types=parsed_nodes, limit=limit
    )


@router.get("/neighbours", response_model=SubgraphResponse)
def read_neighbours(
    node_id: str = Query(min_length=1),
    depth: int = Query(default=1, ge=1, le=2),
    max_nodes: int = Query(default=60, ge=1, le=120),
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> SubgraphResponse:
    return get_neighbours(
        db=db, owner_id=auth.user.id, node_id=node_id, depth=depth, max_nodes=max_nodes
    )


@router.post("/nodes/positions", response_model=BatchPositionsResponse)
def save_node_positions(
    payload: BatchPositionsRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> BatchPositionsResponse:
    pos_map = {item.id: (round(item.x, 1), round(item.y, 1)) for item in payload.positions}
    nodes = (
        db.query(GraphNode)
        .filter(GraphNode.owner_scope == auth.user.id, GraphNode.id.in_(pos_map.keys()))
        .all()
    )
    for node in nodes:
        props = _load_props(node)
        x, y = pos_map[node.id]
        props["x"] = x
        props["y"] = y
        _save_props(node, props)
    db.commit()
    return BatchPositionsResponse(updated=len(nodes))


@router.post("/positions/reset", response_model=BatchPositionsResponse)
def reset_node_positions(
    payload: ResetPositionsRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> BatchPositionsResponse:
    q = db.query(GraphNode).filter(
        GraphNode.owner_scope == auth.user.id,
        GraphNode.properties_json.isnot(None),
    )
    if payload.project_id:
        proj_paper_ids = [
            r[0]
            for r in db.query(ProjectPaper.paper_id)
            .filter(
                ProjectPaper.owner_id == auth.user.id,
                ProjectPaper.project_id == payload.project_id,
            )
            .all()
        ]
        scoped_ids: set[str] = set()
        if proj_paper_ids:
            edges = (
                db.query(GraphEdge.source_node_id, GraphEdge.target_node_id)
                .filter(
                    GraphEdge.owner_scope == auth.user.id,
                    GraphEdge.source_paper_id.in_(proj_paper_ids),
                )
                .all()
            )
            for s_id, t_id in edges:
                scoped_ids.add(s_id)
                scoped_ids.add(t_id)
        candidates = q.all()
        nodes = [
            n
            for n in candidates
            if n.id in scoped_ids or _load_props(n).get("project_id") == payload.project_id
        ]
    else:
        nodes = q.all()

    updated = 0
    for node in nodes:
        props = _load_props(node)
        if "x" in props or "y" in props:
            props.pop("x", None)
            props.pop("y", None)
            _save_props(node, props)
            updated += 1
    db.commit()
    return BatchPositionsResponse(updated=updated)


@router.post("/nodes", response_model=GraphNodeDTO)
def create_node(
    payload: CreateNodeRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> GraphNodeDTO:
    if payload.node_type not in ALLOWED_NODE_TYPES:
        raise AppError(
            code="INVALID_NODE_TYPE",
            message=f"Unsupported node type: {payload.node_type}",
            status_code=400,
        )
    if payload.paper_id:
        owned = (
            db.query(ProjectPaper.id)
            .filter(
                ProjectPaper.owner_id == auth.user.id,
                ProjectPaper.paper_id == payload.paper_id,
            )
            .first()
        )
        if owned is None:
            raise NotFoundError("Referenced paper not found in your library.")

    label = payload.label.strip()
    base_key = _slug_key(label)
    canonical_key = base_key
    exists = (
        db.query(GraphNode.id)
        .filter(
            GraphNode.owner_scope == auth.user.id,
            GraphNode.node_type == payload.node_type,
            GraphNode.canonical_key == canonical_key,
        )
        .first()
    )
    if exists is not None:
        canonical_key = f"{base_key}-{uuid.uuid4().hex[:6]}"

    props: dict[str, object] = {"manual": True, "edited": True}
    if payload.note and payload.note.strip():
        props["note"] = payload.note.strip()
    if payload.project_id:
        props["project_id"] = payload.project_id
    if payload.x is not None:
        props["x"] = round(payload.x, 1)
    if payload.y is not None:
        props["y"] = round(payload.y, 1)
    if payload.w is not None:
        props["w"] = round(payload.w, 1)

    node = GraphNode(
        owner_scope=auth.user.id,
        node_type=payload.node_type,
        canonical_key=canonical_key,
        label=label,
        year=payload.year,
        paper_id=payload.paper_id,
        properties_json=json.dumps(props),
    )
    db.add(node)
    db.commit()
    db.refresh(node)
    return _node_dto(node)


@router.patch("/nodes/{node_id}", response_model=GraphNodeDTO)
def update_node(
    node_id: str,
    payload: UpdateNodeRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> GraphNodeDTO:
    node = (
        db.query(GraphNode)
        .filter(GraphNode.id == node_id, GraphNode.owner_scope == auth.user.id)
        .first()
    )
    if node is None:
        raise NotFoundError("Graph node not found.")

    props = _load_props(node)
    content_changed = False

    if payload.label is not None:
        new_label = payload.label.strip()
        if new_label and new_label != node.label:
            node.label = new_label
            content_changed = True
    if payload.node_type is not None:
        if payload.node_type not in ALLOWED_NODE_TYPES:
            raise AppError(
                code="INVALID_NODE_TYPE",
                message=f"Unsupported node type: {payload.node_type}",
                status_code=400,
            )
        if payload.node_type != node.node_type:
            collision = (
                db.query(GraphNode.id)
                .filter(
                    GraphNode.owner_scope == auth.user.id,
                    GraphNode.node_type == payload.node_type,
                    GraphNode.canonical_key == node.canonical_key,
                    GraphNode.id != node.id,
                )
                .first()
            )
            if collision is not None:
                node.canonical_key = f"{node.canonical_key[:170]}-{uuid.uuid4().hex[:6]}"
            node.node_type = payload.node_type
            content_changed = True
    if payload.clear_year:
        node.year = None
        content_changed = True
    elif payload.year is not None:
        node.year = payload.year
        content_changed = True
    if payload.note is not None:
        trimmed = payload.note.strip()
        if trimmed:
            props["note"] = trimmed
        else:
            props.pop("note", None)
        content_changed = True
    if payload.x is not None:
        props["x"] = round(payload.x, 1)
    if payload.y is not None:
        props["y"] = round(payload.y, 1)
    if payload.w is not None:
        props["w"] = round(payload.w, 1)

    if content_changed:
        props["edited"] = True

    _save_props(node, props)
    db.commit()
    db.refresh(node)
    return _node_dto(node)


@router.delete("/nodes/{node_id}")
def delete_node(
    node_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    node = (
        db.query(GraphNode)
        .filter(GraphNode.id == node_id, GraphNode.owner_scope == auth.user.id)
        .first()
    )
    if node is None:
        raise NotFoundError("Graph node not found.")
    db.query(GraphEdge).filter(
        GraphEdge.owner_scope == auth.user.id,
        (GraphEdge.source_node_id == node.id) | (GraphEdge.target_node_id == node.id),
    ).delete(synchronize_session=False)
    db.delete(node)
    db.commit()
    return {"message": "Node deleted."}


@router.post("/edges", response_model=GraphEdgeDTO)
def create_edge(
    payload: CreateEdgeRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> GraphEdgeDTO:
    if payload.source_node_id == payload.target_node_id:
        raise AppError(
            code="SELF_LOOP_NOT_ALLOWED",
            message="Cannot connect a node to itself.",
            status_code=400,
        )
    src = (
        db.query(GraphNode)
        .filter(GraphNode.id == payload.source_node_id, GraphNode.owner_scope == auth.user.id)
        .first()
    )
    tgt = (
        db.query(GraphNode)
        .filter(GraphNode.id == payload.target_node_id, GraphNode.owner_scope == auth.user.id)
        .first()
    )
    if src is None or tgt is None:
        raise NotFoundError("Source or target node not found.")

    rel_type = _normalize_relation(payload.relation_type)

    # Resolve valid owner-scoped paper_id for provenance FK
    paper_id = payload.source_paper_id
    if paper_id:
        owned = (
            db.query(ProjectPaper.paper_id)
            .filter(ProjectPaper.owner_id == auth.user.id, ProjectPaper.paper_id == paper_id)
            .first()
        )
        if owned is None:
            raise NotFoundError("Referenced source paper not found in your library.")
    else:
        paper_id = src.paper_id or tgt.paper_id
        if not paper_id:
            fallback = (
                db.query(ProjectPaper.paper_id)
                .filter(ProjectPaper.owner_id == auth.user.id)
                .first()
            )
            paper_id = fallback[0] if fallback else None
    if not paper_id:
        raise AppError(
            code="NO_LIBRARY_PAPER",
            message="Import or upload at least one paper before adding custom graph connections.",
            status_code=400,
        )

    dup = (
        db.query(GraphEdge.id)
        .filter(
            GraphEdge.owner_scope == auth.user.id,
            GraphEdge.source_node_id == src.id,
            GraphEdge.target_node_id == tgt.id,
            GraphEdge.relation_type == rel_type,
            GraphEdge.source_paper_id == paper_id,
        )
        .first()
    )
    if dup is not None:
        raise ConflictError("This connection already exists between the selected nodes.")

    edge = GraphEdge(
        owner_scope=auth.user.id,
        source_node_id=src.id,
        target_node_id=tgt.id,
        relation_type=rel_type,
        source_paper_id=paper_id,
        page_ref=payload.page_ref,
        evidence_snippet=payload.evidence_snippet.strip()[:420]
        if payload.evidence_snippet and payload.evidence_snippet.strip()
        else None,
        confidence=payload.confidence,
        extraction_method="manual",
    )
    db.add(edge)
    db.commit()
    db.refresh(edge)
    return _edge_dto(edge)


@router.get("/edges/{edge_id}", response_model=GraphEdgeDTO)
def read_edge_provenance(
    edge_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> GraphEdgeDTO:
    edge = (
        db.query(GraphEdge)
        .filter(GraphEdge.id == edge_id, GraphEdge.owner_scope == auth.user.id)
        .first()
    )
    if edge is None:
        raise NotFoundError("Graph edge not found.")
    return _edge_dto(edge)


@router.patch("/edges/{edge_id}", response_model=GraphEdgeDTO)
def update_edge(
    edge_id: str,
    payload: UpdateEdgeRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> GraphEdgeDTO:
    edge = (
        db.query(GraphEdge)
        .filter(GraphEdge.id == edge_id, GraphEdge.owner_scope == auth.user.id)
        .first()
    )
    if edge is None:
        raise NotFoundError("Graph edge not found.")

    if payload.relation_type is not None:
        new_rel = _normalize_relation(payload.relation_type)
        if new_rel != edge.relation_type:
            dup = (
                db.query(GraphEdge.id)
                .filter(
                    GraphEdge.owner_scope == auth.user.id,
                    GraphEdge.source_node_id == edge.source_node_id,
                    GraphEdge.target_node_id == edge.target_node_id,
                    GraphEdge.relation_type == new_rel,
                    GraphEdge.source_paper_id == edge.source_paper_id,
                    GraphEdge.id != edge.id,
                )
                .first()
            )
            if dup is not None:
                raise ConflictError(
                    "An edge with that relation already exists between these nodes."
                )
            edge.relation_type = new_rel
    if payload.clear_page_ref:
        edge.page_ref = None
    elif payload.page_ref is not None:
        edge.page_ref = payload.page_ref
    if payload.evidence_snippet is not None:
        trimmed = payload.evidence_snippet.strip()[:420]
        edge.evidence_snippet = trimmed or None
    if payload.confidence is not None:
        edge.confidence = payload.confidence
    edge.extraction_method = "manual"

    db.commit()
    db.refresh(edge)
    return _edge_dto(edge)


@router.delete("/edges/{edge_id}")
def delete_edge(
    edge_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    edge = (
        db.query(GraphEdge)
        .filter(GraphEdge.id == edge_id, GraphEdge.owner_scope == auth.user.id)
        .first()
    )
    if edge is None:
        raise NotFoundError("Graph edge not found.")
    db.delete(edge)
    db.commit()
    return {"message": "Connection deleted."}
