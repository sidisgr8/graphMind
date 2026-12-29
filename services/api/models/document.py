"""Document files, processing jobs, extracted chunks, metadata analysis, notes, and tags."""

from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from services.api.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, utc_now


class PaperMetadata(Base, UUIDPrimaryKeyMixin):
    __tablename__ = "paper_metadata"

    paper_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("research_papers.id", ondelete="CASCADE"),
        unique=True,
        index=True,
        nullable=False,
    )
    language: Mapped[str | None] = mapped_column(String(16), nullable=True)
    page_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    references_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    structured_analysis_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    analysis_mode: Mapped[str | None] = mapped_column(String(32), nullable=True)
    analysis_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    analysis_updated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class PaperFile(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "paper_files"
    __table_args__ = (
        UniqueConstraint("owner_id", "sha256_hash", name="uq_paper_file_owner_sha256"),
    )

    owner_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    paper_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("research_papers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    storage_backend: Mapped[str] = mapped_column(String(24), default="local", nullable=False)
    blob_path: Mapped[str] = mapped_column(String(500), nullable=False)
    original_filename: Mapped[str] = mapped_column(String(260), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(100), default="application/pdf", nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    sha256_hash: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    processing_status: Mapped[str] = mapped_column(String(32), default="uploaded", nullable=False)
    processing_progress: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    processing_error_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    processing_error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    ocr_used: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    page_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    retry_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    indexed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    chunks: Mapped[list["DocumentChunk"]] = relationship(
        back_populates="file", cascade="all, delete-orphan"
    )


class ProcessingJob(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "processing_jobs"

    owner_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    job_type: Mapped[str] = mapped_column(String(48), nullable=False)
    target_type: Mapped[str] = mapped_column(String(32), nullable=False)
    target_id: Mapped[str] = mapped_column(String(36), index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="queued", nullable=False)
    progress: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    current_stage: Mapped[str] = mapped_column(String(48), default="queued", nullable=False)
    attempt: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class DocumentChunk(Base, UUIDPrimaryKeyMixin):
    __tablename__ = "document_chunks"

    owner_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    paper_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("research_papers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    file_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("paper_files.id", ondelete="CASCADE"), index=True, nullable=False
    )
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False)
    section_heading: Mapped[str | None] = mapped_column(String(240), nullable=True)
    page_start: Mapped[int] = mapped_column(Integer, nullable=False)
    page_end: Mapped[int] = mapped_column(Integer, nullable=False)
    char_start: Mapped[int] = mapped_column(Integer, nullable=False)
    char_end: Mapped[int] = mapped_column(Integer, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    content_hash: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    token_count: Mapped[int] = mapped_column(Integer, nullable=False)
    embedding_model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    embedding_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )

    file: Mapped[PaperFile] = relationship(back_populates="chunks")


class ResearchNote(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "research_notes"

    owner_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    paper_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("research_papers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    project_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("research_projects.id", ondelete="SET NULL"), nullable=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    content_md: Mapped[str] = mapped_column(Text, nullable=False)
    page_ref: Mapped[int | None] = mapped_column(Integer, nullable=True)


class ResearchTag(Base, UUIDPrimaryKeyMixin):
    __tablename__ = "research_tags"
    __table_args__ = (UniqueConstraint("owner_id", "name", name="uq_owner_tag_name"),)

    owner_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    color: Mapped[str] = mapped_column(String(24), default="#1C3D5A", nullable=False)


class PaperTag(Base):
    __tablename__ = "paper_tags"

    project_paper_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("project_papers.id", ondelete="CASCADE"), primary_key=True
    )
    tag_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("research_tags.id", ondelete="CASCADE"), primary_key=True
    )
