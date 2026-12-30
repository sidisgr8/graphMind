"""Document upload, PDF proxy, ingestion jobs/SSE, analysis, chunks, notes, tags & search."""

import asyncio
import json
from collections.abc import AsyncGenerator

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    Query,
    UploadFile,
    status,
)
from fastapi.responses import Response, StreamingResponse
from sqlalchemy import or_
from sqlalchemy.orm import Session

from services.api.core.config import get_settings
from services.api.core.database import SessionLocal, get_db
from services.api.core.exceptions import AppError, ConflictError, NotFoundError
from services.api.deps import AuthContext, get_auth_context, record_audit_log
from services.api.models.document import (
    DocumentChunk,
    PaperFile,
    PaperMetadata,
    PaperTag,
    ProcessingJob,
    ResearchNote,
    ResearchTag,
)
from services.api.models.research import ProjectPaper, ResearchPaper, ResearchProject
from services.api.schemas.common import MessageResponse
from services.api.schemas.documents import (
    ChunkSearchHitResponse,
    ChunkSearchRequest,
    DocumentChunkResponse,
    NoteCreateRequest,
    NoteResponse,
    NoteUpdateRequest,
    PaperAnalysisResponse,
    PaperFileResponse,
    ProcessingJobResponse,
    TagCreateRequest,
    TagResponse,
    UploadBatchResponse,
    UploadedFileResult,
)
from services.document_engine.analyzer import StructuredPaperAnalysis, analyze_paper_extractive
from services.document_engine.extractor import extract_pdf_document
from services.document_engine.pipeline import process_paper_file
from services.document_engine.storage import StorageBackend, build_storage_backend
from services.document_engine.validator import PDFValidationError, validate_pdf_upload
from services.retrieval_engine.discovery.base import normalize_title
from services.retrieval_engine.indexing.index import search_user_chunks

router = APIRouter(tags=["documents"])


def get_storage() -> StorageBackend:
    settings = get_settings()
    return build_storage_backend(
        backend=settings.storage_backend,
        local_root=settings.local_storage_path,
        azure_connection_string=settings.azure_storage_connection_string,
        azure_container=settings.azure_storage_container_raw,
    )


def _run_ingestion_background(file_id: str, job_id: str) -> None:
    db = SessionLocal()
    try:
        process_paper_file(
            db=db,
            file_id=file_id,
            job_id=job_id,
            storage=get_storage(),
        )
    finally:
        db.close()


def _verify_paper_access(db: Session, paper_id: str, owner_id: str) -> ResearchPaper:
    paper = (
        db.query(ResearchPaper)
        .filter(
            ResearchPaper.id == paper_id,
            or_(
                ResearchPaper.is_private_upload.is_(False),
                ResearchPaper.owner_id == owner_id,
            ),
        )
        .first()
    )
    if paper is None:
        raise NotFoundError("Research paper not found.")
    return paper


@router.post(
    "/library/upload",
    response_model=UploadBatchResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_pdfs(
    background_tasks: BackgroundTasks,
    files: list[UploadFile] = File(...),
    project_id: str | None = Form(default=None),
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
    storage: StorageBackend = Depends(get_storage),
) -> UploadBatchResponse:
    settings = get_settings()
    if project_id:
        project = (
            db.query(ResearchProject)
            .filter(ResearchProject.id == project_id, ResearchProject.owner_id == auth.user.id)
            .first()
        )
        if project is None:
            raise NotFoundError("Target research project not found.")

    if not files:
        raise AppError("NO_FILES", "Please select at least one PDF file to upload.")

    items: list[UploadedFileResult] = []
    uploaded_count = 0
    duplicate_count = 0

    max_bytes = settings.max_upload_size_mb * 1024 * 1024
    for upload in files:
        # Read at most max_bytes + 1 so oversized uploads cannot exhaust container RAM
        raw = await upload.read(max_bytes + 1)
        try:
            validated = validate_pdf_upload(
                filename=upload.filename or "document.pdf",
                content=raw,
                content_type=upload.content_type,
                max_size_mb=settings.max_upload_size_mb,
            )
        except PDFValidationError as exc:
            raise AppError(exc.code, exc.message) from exc

        existing_file = (
            db.query(PaperFile)
            .filter(
                PaperFile.owner_id == auth.user.id,
                PaperFile.sha256_hash == validated.sha256_hash,
            )
            .first()
        )
        if existing_file is not None:
            existing_link = (
                db.query(ProjectPaper)
                .filter(
                    ProjectPaper.owner_id == auth.user.id,
                    ProjectPaper.paper_id == existing_file.paper_id,
                )
                .first()
            )
            duplicate_count += 1
            items.append(
                UploadedFileResult(
                    paper_id=existing_file.paper_id,
                    library_entry_id=existing_link.id if existing_link else "",
                    file_id=existing_file.id,
                    job_id=None,
                    filename=validated.filename,
                    status="duplicate",
                )
            )
            continue

        placeholder_title = validated.filename.removesuffix(".pdf")
        paper = ResearchPaper(
            title=placeholder_title,
            normalized_title=normalize_title(placeholder_title)[:600],
            is_private_upload=True,
            owner_id=auth.user.id,
        )
        db.add(paper)
        db.flush()

        link = ProjectPaper(
            owner_id=auth.user.id,
            project_id=project_id or None,
            paper_id=paper.id,
            import_source="manual_upload",
        )
        db.add(link)
        db.flush()

        paper_file = PaperFile(
            owner_id=auth.user.id,
            paper_id=paper.id,
            storage_backend=storage.backend_name,
            blob_path="pending",
            original_filename=validated.filename,
            mime_type=validated.mime_type,
            file_size_bytes=validated.size_bytes,
            sha256_hash=validated.sha256_hash,
            processing_status="queued",
            processing_progress=5,
        )
        db.add(paper_file)
        db.flush()

        blob_key = f"papers-raw/{auth.user.id}/{paper.id}/{paper_file.id}.pdf"
        storage.put_bytes(blob_key, validated.content)
        paper_file.blob_path = blob_key

        job = ProcessingJob(
            owner_id=auth.user.id,
            job_type="pdf_ingest",
            target_type="paper_file",
            target_id=paper_file.id,
            status="queued",
            progress=5,
            current_stage="queued",
        )
        db.add(job)
        db.flush()

        record_audit_log(
            db,
            action="document.uploaded",
            user_id=auth.user.id,
            resource_type="paper_file",
            resource_id=paper_file.id,
            metadata={"size_bytes": validated.size_bytes, "filename": validated.filename},
        )
        db.commit()

        # Process synchronously in tests for deterministic assertions; background otherwise
        if settings.app_env == "test":
            process_paper_file(db=db, file_id=paper_file.id, job_id=job.id, storage=storage)
        else:
            background_tasks.add_task(
                _run_ingestion_background,
                paper_file.id,
                job.id,
            )

        uploaded_count += 1
        items.append(
            UploadedFileResult(
                paper_id=paper.id,
                library_entry_id=link.id,
                file_id=paper_file.id,
                job_id=job.id,
                filename=validated.filename,
                status="uploaded",
            )
        )

    return UploadBatchResponse(
        uploaded_count=uploaded_count,
        duplicate_count=duplicate_count,
        items=items,
    )


@router.get("/library/{paper_id}/files", response_model=list[PaperFileResponse])
def list_paper_files(
    paper_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> list[PaperFileResponse]:
    files = (
        db.query(PaperFile)
        .filter(PaperFile.paper_id == paper_id, PaperFile.owner_id == auth.user.id)
        .order_by(PaperFile.created_at.desc())
        .all()
    )
    return [PaperFileResponse.model_validate(f) for f in files]


@router.get("/library/{paper_id}/file")
def download_paper_file(
    paper_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
    storage: StorageBackend = Depends(get_storage),
) -> Response:
    paper_file = (
        db.query(PaperFile)
        .filter(PaperFile.paper_id == paper_id, PaperFile.owner_id == auth.user.id)
        .order_by(PaperFile.created_at.desc())
        .first()
    )
    if paper_file is None:
        raise NotFoundError("Uploaded PDF not found for this paper.")

    content = storage.get_bytes(paper_file.blob_path)
    return Response(
        content=content,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{paper_file.original_filename}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post("/library/{paper_id}/retry", response_model=ProcessingJobResponse)
def retry_paper_processing(
    paper_id: str,
    background_tasks: BackgroundTasks,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
    storage: StorageBackend = Depends(get_storage),
) -> ProcessingJobResponse:
    settings = get_settings()
    paper_file = (
        db.query(PaperFile)
        .filter(PaperFile.paper_id == paper_id, PaperFile.owner_id == auth.user.id)
        .order_by(PaperFile.created_at.desc())
        .first()
    )
    if paper_file is None:
        raise NotFoundError("Uploaded PDF not found for this paper.")

    paper_file.retry_count += 1
    paper_file.processing_status = "queued"
    paper_file.processing_progress = 5
    paper_file.processing_error_code = None
    paper_file.processing_error_message = None

    job = ProcessingJob(
        owner_id=auth.user.id,
        job_type="pdf_ingest",
        target_type="paper_file",
        target_id=paper_file.id,
        status="queued",
        progress=5,
        current_stage="queued",
        attempt=paper_file.retry_count + 1,
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    if settings.app_env == "test":
        process_paper_file(db=db, file_id=paper_file.id, job_id=job.id, storage=storage)
        db.refresh(job)
    else:
        background_tasks.add_task(
            _run_ingestion_background,
            paper_file.id,
            job.id,
        )

    return ProcessingJobResponse.model_validate(job)


@router.get("/library/{paper_id}/analysis", response_model=PaperAnalysisResponse)
def get_paper_analysis(
    paper_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> PaperAnalysisResponse:
    _verify_paper_access(db, paper_id, auth.user.id)
    meta = db.query(PaperMetadata).filter(PaperMetadata.paper_id == paper_id).first()
    if meta is None or not meta.structured_analysis_json:
        raise NotFoundError("Structured analysis has not been generated for this paper yet.")

    refs: list[str] = []
    if meta.references_json:
        try:
            refs = json.loads(meta.references_json)
        except json.JSONDecodeError:
            refs = []

    analysis = StructuredPaperAnalysis.model_validate_json(meta.structured_analysis_json)
    return PaperAnalysisResponse(
        paper_id=paper_id,
        analysis_mode=meta.analysis_mode or analysis.analysis_mode,
        page_count=meta.page_count,
        references_count=len(refs),
        analysis_updated_at=meta.analysis_updated_at,
        analysis=analysis,
    )


@router.post("/library/{paper_id}/analysis/regenerate", response_model=PaperAnalysisResponse)
def regenerate_paper_analysis(
    paper_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
    storage: StorageBackend = Depends(get_storage),
) -> PaperAnalysisResponse:
    paper_file = (
        db.query(PaperFile)
        .filter(PaperFile.paper_id == paper_id, PaperFile.owner_id == auth.user.id)
        .order_by(PaperFile.created_at.desc())
        .first()
    )
    if paper_file is None:
        raise NotFoundError("Upload a PDF for this paper before regenerating analysis.")

    pdf_bytes = storage.get_bytes(paper_file.blob_path)
    extracted = extract_pdf_document(pdf_bytes, fallback_filename=paper_file.original_filename)
    analysis = analyze_paper_extractive(extracted)

    meta = db.query(PaperMetadata).filter(PaperMetadata.paper_id == paper_id).first()
    if meta is None:
        meta = PaperMetadata(paper_id=paper_id)
        db.add(meta)
    meta.page_count = extracted.page_count
    meta.references_json = json.dumps(extracted.references)
    meta.structured_analysis_json = analysis.model_dump_json()
    meta.analysis_mode = analysis.analysis_mode
    meta.analysis_version += 1
    db.commit()
    db.refresh(meta)

    return PaperAnalysisResponse(
        paper_id=paper_id,
        analysis_mode=meta.analysis_mode or analysis.analysis_mode,
        page_count=meta.page_count,
        references_count=len(extracted.references),
        analysis_updated_at=meta.analysis_updated_at,
        analysis=analysis,
    )


@router.get("/library/{paper_id}/chunks", response_model=list[DocumentChunkResponse])
def list_paper_chunks(
    paper_id: str,
    limit: int = Query(default=100, ge=1, le=500),
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> list[DocumentChunkResponse]:
    chunks = (
        db.query(DocumentChunk)
        .filter(DocumentChunk.paper_id == paper_id, DocumentChunk.owner_id == auth.user.id)
        .order_by(DocumentChunk.chunk_index.asc())
        .limit(limit)
        .all()
    )
    return [DocumentChunkResponse.model_validate(c) for c in chunks]


@router.post("/library/search", response_model=list[ChunkSearchHitResponse])
def search_indexed_chunks(
    payload: ChunkSearchRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> list[ChunkSearchHitResponse]:
    hits = search_user_chunks(
        db=db,
        owner_id=auth.user.id,
        query=payload.query,
        project_id=payload.project_id,
        paper_ids=payload.paper_ids,
        mode=payload.mode,
        top_k=payload.top_k,
    )
    return [
        ChunkSearchHitResponse(
            chunk_id=h.chunk_id,
            paper_id=h.paper_id,
            paper_title=h.paper_title,
            section_heading=h.section_heading,
            page_start=h.page_start,
            page_end=h.page_end,
            content=h.content,
            score=h.score,
            bm25_score=h.bm25_score,
            vector_score=h.vector_score,
            retrieval_sources=h.retrieval_sources,
        )
        for h in hits
    ]


@router.get("/library/{paper_id}/notes", response_model=list[NoteResponse])
def list_notes(
    paper_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> list[NoteResponse]:
    _verify_paper_access(db, paper_id, auth.user.id)
    notes = (
        db.query(ResearchNote)
        .filter(ResearchNote.paper_id == paper_id, ResearchNote.owner_id == auth.user.id)
        .order_by(ResearchNote.updated_at.desc())
        .all()
    )
    return [NoteResponse.model_validate(n) for n in notes]


@router.post(
    "/library/{paper_id}/notes",
    response_model=NoteResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_note(
    paper_id: str,
    payload: NoteCreateRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> NoteResponse:
    _verify_paper_access(db, paper_id, auth.user.id)
    note = ResearchNote(
        owner_id=auth.user.id,
        paper_id=paper_id,
        project_id=payload.project_id,
        title=payload.title.strip(),
        content_md=payload.content_md.strip(),
        page_ref=payload.page_ref,
    )
    db.add(note)
    db.commit()
    db.refresh(note)
    return NoteResponse.model_validate(note)


@router.patch("/library/notes/{note_id}", response_model=NoteResponse)
def update_note(
    note_id: str,
    payload: NoteUpdateRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> NoteResponse:
    note = (
        db.query(ResearchNote)
        .filter(ResearchNote.id == note_id, ResearchNote.owner_id == auth.user.id)
        .first()
    )
    if note is None:
        raise NotFoundError("Research note not found.")
    if payload.title is not None:
        note.title = payload.title.strip()
    if payload.content_md is not None:
        note.content_md = payload.content_md.strip()
    if payload.page_ref is not None:
        note.page_ref = payload.page_ref
    db.commit()
    db.refresh(note)
    return NoteResponse.model_validate(note)


@router.delete("/library/notes/{note_id}", response_model=MessageResponse)
def delete_note(
    note_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> MessageResponse:
    note = (
        db.query(ResearchNote)
        .filter(ResearchNote.id == note_id, ResearchNote.owner_id == auth.user.id)
        .first()
    )
    if note is None:
        raise NotFoundError("Research note not found.")
    db.delete(note)
    db.commit()
    return MessageResponse(message="Note deleted.")


@router.get("/tags", response_model=list[TagResponse])
def list_tags(
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> list[TagResponse]:
    tags = (
        db.query(ResearchTag)
        .filter(ResearchTag.owner_id == auth.user.id)
        .order_by(ResearchTag.name.asc())
        .all()
    )
    return [TagResponse.model_validate(t) for t in tags]


@router.post("/tags", response_model=TagResponse, status_code=status.HTTP_201_CREATED)
def create_tag(
    payload: TagCreateRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> TagResponse:
    clean_name = payload.name.strip()
    existing = (
        db.query(ResearchTag)
        .filter(ResearchTag.owner_id == auth.user.id, ResearchTag.name == clean_name)
        .first()
    )
    if existing is not None:
        raise ConflictError("Tag already exists.", code="TAG_EXISTS")
    tag = ResearchTag(owner_id=auth.user.id, name=clean_name, color=payload.color)
    db.add(tag)
    db.commit()
    db.refresh(tag)
    return TagResponse.model_validate(tag)


@router.delete("/tags/{tag_id}", response_model=MessageResponse)
def delete_tag(
    tag_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> MessageResponse:
    tag = (
        db.query(ResearchTag)
        .filter(ResearchTag.id == tag_id, ResearchTag.owner_id == auth.user.id)
        .first()
    )
    if tag is None:
        raise NotFoundError("Tag not found.")
    db.delete(tag)
    db.commit()
    return MessageResponse(message="Tag deleted.")


@router.post("/library/entries/{entry_id}/tags/{tag_id}", response_model=MessageResponse)
def attach_tag(
    entry_id: str,
    tag_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> MessageResponse:
    entry = (
        db.query(ProjectPaper)
        .filter(ProjectPaper.id == entry_id, ProjectPaper.owner_id == auth.user.id)
        .first()
    )
    tag = (
        db.query(ResearchTag)
        .filter(ResearchTag.id == tag_id, ResearchTag.owner_id == auth.user.id)
        .first()
    )
    if entry is None or tag is None:
        raise NotFoundError("Library entry or tag not found.")
    exists = (
        db.query(PaperTag)
        .filter(PaperTag.project_paper_id == entry_id, PaperTag.tag_id == tag_id)
        .first()
    )
    if exists is None:
        db.add(PaperTag(project_paper_id=entry_id, tag_id=tag_id))
        db.commit()
    return MessageResponse(message="Tag attached.")


@router.get("/jobs/{job_id}", response_model=ProcessingJobResponse)
def get_job(
    job_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> ProcessingJobResponse:
    job = (
        db.query(ProcessingJob)
        .filter(ProcessingJob.id == job_id, ProcessingJob.owner_id == auth.user.id)
        .first()
    )
    if job is None:
        raise NotFoundError("Processing job not found.")
    return ProcessingJobResponse.model_validate(job)


@router.get("/jobs/{job_id}/events")
async def stream_job_events(
    job_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    initial = (
        db.query(ProcessingJob)
        .filter(ProcessingJob.id == job_id, ProcessingJob.owner_id == auth.user.id)
        .first()
    )
    if initial is None:
        raise NotFoundError("Processing job not found.")

    async def event_stream() -> AsyncGenerator[str, None]:
        for _ in range(120):
            session = SessionLocal()
            try:
                current = (
                    session.query(ProcessingJob)
                    .filter(ProcessingJob.id == job_id, ProcessingJob.owner_id == auth.user.id)
                    .first()
                )
                if current is None:
                    break
                payload = {
                    "job_id": current.id,
                    "status": current.status,
                    "stage": current.current_stage,
                    "progress": current.progress,
                    "error_message": current.error_message,
                }
                yield f"data: {json.dumps(payload)}\n\n"
                if current.status in {"completed", "failed"}:
                    break
            finally:
                session.close()
            await asyncio.sleep(0.5)

    return StreamingResponse(event_stream(), media_type="text/event-stream")
