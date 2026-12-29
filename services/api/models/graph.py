"""Provenance-backed knowledge graph node and edge models (SQL-backed Neo4j mirror)."""

from sqlalchemy import Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from services.api.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class GraphNode(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "graph_nodes"
    __table_args__ = (
        UniqueConstraint(
            "owner_scope", "node_type", "canonical_key", name="uq_graph_node_scope_type_key"
        ),
    )

    owner_scope: Mapped[str] = mapped_column(String(36), index=True, nullable=False)
    node_type: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    canonical_key: Mapped[str] = mapped_column(String(240), index=True, nullable=False)
    label: Mapped[str] = mapped_column(String(260), nullable=False)
    year: Mapped[int | None] = mapped_column(Integer, index=True, nullable=True)
    paper_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("research_papers.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    properties_json: Mapped[str | None] = mapped_column(Text, nullable=True)


class GraphEdge(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "graph_edges"
    __table_args__ = (
        UniqueConstraint(
            "owner_scope",
            "source_node_id",
            "target_node_id",
            "relation_type",
            "source_paper_id",
            name="uq_graph_edge_unique",
        ),
    )

    owner_scope: Mapped[str] = mapped_column(String(36), index=True, nullable=False)
    source_node_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("graph_nodes.id", ondelete="CASCADE"), index=True, nullable=False
    )
    target_node_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("graph_nodes.id", ondelete="CASCADE"), index=True, nullable=False
    )
    relation_type: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    source_paper_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("research_papers.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    page_ref: Mapped[int | None] = mapped_column(Integer, nullable=True)
    evidence_snippet: Mapped[str | None] = mapped_column(String(420), nullable=True)
    confidence: Mapped[float] = mapped_column(Float, default=0.85, nullable=False)
    extraction_method: Mapped[str] = mapped_column(String(32), default="metadata", nullable=False)
