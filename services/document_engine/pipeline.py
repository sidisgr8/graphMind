"""Idempotent document ingestion pipeline with persisted stage tracking."""

import json
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from services.api.core.logging import get_logger
from services.api.models.document import DocumentChunk, PaperFile, PaperMetadata, ProcessingJob
from services.api.models.research import PaperAuthor, ResearchPaper
from services.document_engine.analyzer import analyze_paper_extractive
from services.document_engine.chunker import chunk_document
from services.document_engine.extractor import extract_pdf_document
from services.document_engine.storage import LocalPrivateStorage, StorageBackend
from services.retrieval_engine.discovery.base import normalize_title
from services.retrieval_engine.indexing.embeddings import (
    EmbeddingProvider,
    build_embedding_provider,
)

logger = get_logger("graphmind.pipeline")


def _update_stage(
    db: Session,
    paper_file: PaperFile,
    job: ProcessingJob | None,
    stage: str,
    progress: int,
    status: str | None = None,
) -> None:
    paper_file.processing_status = stage
    paper_file.processing_progress = progress
    if job is not None:
        job.current_stage = stage
        job.progress = progress
        if status is not None:
            job.status = status
    db.commit()


def process_paper_file(
    db: Session,
    file_id: str,
    job_id: str | None = None,
    storage: StorageBackend | None = None,
    embedder: EmbeddingProvider | None = None,
) -> PaperFile:
    """Execute full PDF ingestion pipeline for one stored PaperFile."""
    store = storage or LocalPrivateStorage()
    if embedder is None:
        from services.api.core.config import get_settings

        s = get_settings()
        emb = build_embedding_provider(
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
        emb = embedder

    paper_file = db.query(PaperFile).filter(PaperFile.id == file_id).first()
    if paper_file is None:
        raise ValueError(f"PaperFile not found: {file_id}")

    job = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first() if job_id else None
    if job is not None:
        job.started_at = datetime.now(UTC)
        job.error_message = None

    paper_file.processing_error_code = None
    paper_file.processing_error_message = None

    try:
        # 1. Extracting text, layout, metadata, sections & references
        _update_stage(db, paper_file, job, "extracting", 20, status="running")
        pdf_bytes = store.get_bytes(paper_file.blob_path)
        extracted = extract_pdf_document(pdf_bytes, fallback_filename=paper_file.original_filename)

        paper_file.page_count = extracted.page_count
        paper_file.ocr_used = extracted.ocr_used

        paper = db.query(ResearchPaper).filter(ResearchPaper.id == paper_file.paper_id).first()
        if paper is not None:
            # Update placeholder title/abstract extracted from the PDF
            if extracted.title and (
                not paper.title
                or paper.title == paper_file.original_filename.removesuffix(".pdf")
            ):
                paper.title = extracted.title
                paper.normalized_title = normalize_title(extracted.title)[:600]
            if extracted.abstract and not paper.abstract:
                paper.abstract = extracted.abstract
            if extracted.authors and not paper.authors:
                for order, name in enumerate(extracted.authors[:25]):
                    db.add(
                        PaperAuthor(paper_id=paper.id, author_name=name[:240], author_order=order)
                    )

        # 2. Analysing structure & generating grounded 10-field summary
        _update_stage(db, paper_file, job, "analysing", 45)
        analysis = analyze_paper_extractive(extracted)
        meta = db.query(PaperMetadata).filter(PaperMetadata.paper_id == paper_file.paper_id).first()
        if meta is None:
            meta = PaperMetadata(paper_id=paper_file.paper_id)
            db.add(meta)
        meta.language = extracted.language
        meta.page_count = extracted.page_count
        meta.references_json = json.dumps(extracted.references)
        meta.structured_analysis_json = analysis.model_dump_json()
        meta.analysis_mode = analysis.analysis_mode
        meta.analysis_updated_at = datetime.now(UTC)

        # 3. Structure-aware chunking + embedding generation
        _update_stage(db, paper_file, job, "generating_embeddings", 70)
        chunks = chunk_document(extracted)
        embeddings = emb.embed_texts([c.content for c in chunks]) if chunks else []

        # 4. Indexing (replace previous chunks idempotently for this file)
        _update_stage(db, paper_file, job, "indexing", 88)
        db.query(DocumentChunk).filter(DocumentChunk.file_id == paper_file.id).delete()
        for chunk, vec in zip(chunks, embeddings, strict=True):
            db.add(
                DocumentChunk(
                    owner_id=paper_file.owner_id,
                    paper_id=paper_file.paper_id,
                    file_id=paper_file.id,
                    chunk_index=chunk.chunk_index,
                    section_heading=chunk.section_heading,
                    page_start=chunk.page_start,
                    page_end=chunk.page_end,
                    char_start=chunk.char_start,
                    char_end=chunk.char_end,
                    content=chunk.content,
                    content_hash=chunk.content_hash,
                    token_count=chunk.token_count,
                    embedding_model=emb.model_name,
                    embedding_json=json.dumps(vec),
                )
            )

        # 5. Graph construction stage (mirrors extracted entities into user's knowledge graph)
        _update_stage(db, paper_file, job, "graph_construction", 94)
        from services.knowledge_engine.builder import rebuild_user_graph

        rebuild_user_graph(db=db, owner_id=paper_file.owner_id)

        now = datetime.now(UTC)
        paper_file.indexed_at = now
        if job is not None:
            job.completed_at = now
        _update_stage(db, paper_file, job, "completed", 100, status="completed")
        logger.info(
            "document_processed",
            file_id=paper_file.id,
            paper_id=paper_file.paper_id,
            pages=extracted.page_count,
            chunks=len(chunks),
            ocr_needed=extracted.ocr_needed,
        )
        return paper_file
    except Exception as exc:
        logger.exception("document_processing_failed", file_id=paper_file.id, error=str(exc))
        db.rollback()
        failed_file = db.query(PaperFile).filter(PaperFile.id == file_id).first()
        failed_job = (
            db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first() if job_id else None
        )
        if failed_file is not None:
            failed_file.processing_status = "failed"
            failed_file.processing_error_code = type(exc).__name__
            failed_file.processing_error_message = str(exc)[:500]
        if failed_job is not None:
            failed_job.status = "failed"
            failed_job.current_stage = "failed"
            failed_job.error_message = str(exc)[:500]
            failed_job.completed_at = datetime.now(UTC)
        db.commit()
        return failed_file or paper_file
