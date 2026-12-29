"""Core research project, scholarly paper, author, and project-paper association models."""

from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from services.api.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, utc_now


class ResearchProject(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "research_projects"

    owner_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    research_question: Mapped[str | None] = mapped_column(Text, nullable=True)
    domain: Mapped[str | None] = mapped_column(String(120), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="active", nullable=False)

    owner: Mapped["User"] = relationship(back_populates="projects")  # type: ignore[name-defined]  # noqa: F821
    project_papers: Mapped[list["ProjectPaper"]] = relationship(
        back_populates="project", cascade="all, delete-orphan"
    )


class ResearchPaper(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Canonical scholarly work metadata. Private user uploads are strictly owner-scoped."""

    __tablename__ = "research_papers"

    canonical_doi: Mapped[str | None] = mapped_column(
        String(255), unique=True, index=True, nullable=True
    )
    openalex_id: Mapped[str | None] = mapped_column(
        String(128), unique=True, index=True, nullable=True
    )
    semantic_scholar_id: Mapped[str | None] = mapped_column(
        String(128), unique=True, index=True, nullable=True
    )
    arxiv_id: Mapped[str | None] = mapped_column(
        String(64), unique=True, index=True, nullable=True
    )
    title: Mapped[str] = mapped_column(String(600), nullable=False)
    normalized_title: Mapped[str] = mapped_column(String(600), index=True, nullable=False)
    abstract: Mapped[str | None] = mapped_column(Text, nullable=True)
    publication_year: Mapped[int | None] = mapped_column(Integer, index=True, nullable=True)
    publication_date: Mapped[str | None] = mapped_column(String(32), nullable=True)
    venue: Mapped[str | None] = mapped_column(String(300), nullable=True)
    citation_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    citation_source: Mapped[str | None] = mapped_column(String(64), nullable=True)
    is_open_access: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    open_access_pdf_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    external_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    topics_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_private_upload: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    owner_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=True
    )

    authors: Mapped[list["PaperAuthor"]] = relationship(
        back_populates="paper", cascade="all, delete-orphan"
    )


class PaperAuthor(Base, UUIDPrimaryKeyMixin):
    __tablename__ = "paper_authors"

    paper_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("research_papers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    author_name: Mapped[str] = mapped_column(String(240), nullable=False)
    author_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    orcid: Mapped[str | None] = mapped_column(String(64), nullable=True)
    affiliation: Mapped[str | None] = mapped_column(String(300), nullable=True)

    paper: Mapped[ResearchPaper] = relationship(back_populates="authors")


class ProjectPaper(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "project_papers"
    __table_args__ = (
        UniqueConstraint("owner_id", "project_id", "paper_id", name="uq_owner_project_paper"),
    )

    owner_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    project_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("research_projects.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    paper_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("research_papers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    import_source: Mapped[str] = mapped_column(String(32), default="manual", nullable=False)
    is_bookmarked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    reading_status: Mapped[str] = mapped_column(String(24), default="unread", nullable=False)
    relevance_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    relevance_explanation_json: Mapped[str | None] = mapped_column(Text, nullable=True)

    project: Mapped[ResearchProject | None] = relationship(back_populates="project_papers")
    paper: Mapped[ResearchPaper] = relationship()
    added_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
