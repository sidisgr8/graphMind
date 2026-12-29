"""Pydantic schemas for PDF uploads, jobs, analysis, chunks, notes, tags, and chunk search."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from services.document_engine.analyzer import StructuredPaperAnalysis


class PaperFileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    paper_id: str
    original_filename: str
    file_size_bytes: int
    sha256_hash: str
    processing_status: str
    processing_progress: int
    processing_error_code: str | None = None
    processing_error_message: str | None = None
    ocr_used: bool
    page_count: int | None = None
    retry_count: int
    indexed_at: datetime | None = None
    created_at: datetime


class ProcessingJobResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    job_type: str
    target_type: str
    target_id: str
    status: str
    progress: int
    current_stage: str
    attempt: int
    error_message: str | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None
    created_at: datetime


class UploadedFileResult(BaseModel):
    paper_id: str
    library_entry_id: str
    file_id: str
    job_id: str | None = None
    filename: str
    status: Literal["uploaded", "duplicate"]


class UploadBatchResponse(BaseModel):
    uploaded_count: int
    duplicate_count: int
    items: list[UploadedFileResult]


class PaperAnalysisResponse(BaseModel):
    paper_id: str
    analysis_mode: str
    page_count: int | None = None
    references_count: int = 0
    analysis_updated_at: datetime | None = None
    analysis: StructuredPaperAnalysis


class DocumentChunkResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    chunk_index: int
    section_heading: str | None = None
    page_start: int
    page_end: int
    char_start: int
    char_end: int
    content: str
    token_count: int
    embedding_model: str | None = None


class ChunkSearchRequest(BaseModel):
    query: str = Field(min_length=2, max_length=500)
    project_id: str | None = None
    paper_ids: list[str] | None = None
    mode: Literal["keyword", "vector", "hybrid"] = "hybrid"
    top_k: int = Field(default=8, ge=1, le=30)


class ChunkSearchHitResponse(BaseModel):
    chunk_id: str
    paper_id: str
    paper_title: str
    section_heading: str | None = None
    page_start: int
    page_end: int
    content: str
    score: float
    bm25_score: float
    vector_score: float
    retrieval_sources: list[str]


class NoteCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    content_md: str = Field(min_length=1, max_length=20000)
    page_ref: int | None = Field(default=None, ge=1)
    project_id: str | None = None


class NoteUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    content_md: str | None = Field(default=None, min_length=1, max_length=20000)
    page_ref: int | None = Field(default=None, ge=1)


class NoteResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    paper_id: str
    project_id: str | None = None
    title: str
    content_md: str
    page_ref: int | None = None
    created_at: datetime
    updated_at: datetime


class TagCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=64)
    color: str = Field(default="#1C3D5A", max_length=24)


class TagResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    color: str
