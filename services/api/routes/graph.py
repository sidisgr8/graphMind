"""Interactive knowledge graph REST endpoints (owner-scoped with full edge provenance)."""

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from services.api.core.database import get_db
from services.api.core.exceptions import NotFoundError
from services.api.deps import AuthContext, get_auth_context
from services.api.models.graph import GraphEdge
from services.knowledge_engine.builder import rebuild_user_graph
from services.knowledge_engine.queries import (
    GraphEdgeDTO,
    GraphNodeDTO,
    SubgraphResponse,
    _edge_dto,
    get_neighbours,
    get_subgraph,
    search_graph_nodes,
)

router = APIRouter(prefix="/graph", tags=["graph"])


class RebuildGraphResponse(BaseModel):
    papers: int
    nodes: int
    edges: int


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
