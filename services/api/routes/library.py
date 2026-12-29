"""User research library endpoints (list, filter, bookmark, reading status, remove)."""

import json

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session, joinedload

from services.api.core.database import get_db
from services.api.core.exceptions import NotFoundError
from services.api.deps import AuthContext, get_auth_context, record_audit_log
from services.api.models.research import ProjectPaper, ResearchPaper, ResearchProject
from services.api.routes.discovery import serialize_stored_paper
from services.api.schemas.common import MessageResponse, PaginatedResponse
from services.api.schemas.discovery import (
    LibraryEntryResponse,
    LibraryUpdateRequest,
)

router = APIRouter(prefix="/library", tags=["library"])


def serialize_library_entry(entry: ProjectPaper) -> LibraryEntryResponse:
    reasons: list[str] = []
    if entry.relevance_explanation_json:
        try:
            parsed = json.loads(entry.relevance_explanation_json)
            if isinstance(parsed, list):
                reasons = [str(r) for r in parsed]
        except json.JSONDecodeError:
            reasons = []

    return LibraryEntryResponse(
        id=entry.id,
        paper_id=entry.paper_id,
        project_id=entry.project_id,
        project_title=entry.project.title if entry.project else None,
        import_source=entry.import_source,
        is_bookmarked=entry.is_bookmarked,
        reading_status=entry.reading_status,  # type: ignore[arg-type]
        relevance_score=entry.relevance_score,
        relevance_reasons=reasons,
        added_at=entry.added_at,
        paper=serialize_stored_paper(entry.paper),
    )


@router.get("", response_model=PaginatedResponse[LibraryEntryResponse])
def list_library(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    project_id: str | None = Query(default=None),
    search: str | None = Query(default=None, max_length=120),
    year_from: int | None = Query(default=None, ge=1800, le=2100),
    year_to: int | None = Query(default=None, ge=1800, le=2100),
    bookmarked: bool | None = Query(default=None),
    reading_status: str | None = Query(default=None),
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> PaginatedResponse[LibraryEntryResponse]:
    query = (
        db.query(ProjectPaper)
        .join(ResearchPaper, ProjectPaper.paper_id == ResearchPaper.id)
        .options(
            joinedload(ProjectPaper.paper).joinedload(ResearchPaper.authors),
            joinedload(ProjectPaper.project),
        )
        .filter(ProjectPaper.owner_id == auth.user.id)
    )

    if project_id:
        query = query.filter(ProjectPaper.project_id == project_id)
    if bookmarked is not None:
        query = query.filter(ProjectPaper.is_bookmarked.is_(bookmarked))
    if reading_status in {"unread", "reading", "reviewed"}:
        query = query.filter(ProjectPaper.reading_status == reading_status)
    if year_from is not None:
        query = query.filter(ResearchPaper.publication_year >= year_from)
    if year_to is not None:
        query = query.filter(ResearchPaper.publication_year <= year_to)
    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            ResearchPaper.title.ilike(term)
            | ResearchPaper.abstract.ilike(term)
            | ResearchPaper.venue.ilike(term)
        )

    total = query.count()
    rows = (
        query.order_by(ProjectPaper.added_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return PaginatedResponse(
        items=[serialize_library_entry(r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.patch("/{entry_id}", response_model=LibraryEntryResponse)
def update_library_entry(
    entry_id: str,
    payload: LibraryUpdateRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> LibraryEntryResponse:
    entry = (
        db.query(ProjectPaper)
        .options(
            joinedload(ProjectPaper.paper).joinedload(ResearchPaper.authors),
            joinedload(ProjectPaper.project),
        )
        .filter(ProjectPaper.id == entry_id, ProjectPaper.owner_id == auth.user.id)
        .first()
    )
    if entry is None:
        raise NotFoundError("Library entry not found.")

    if payload.is_bookmarked is not None:
        entry.is_bookmarked = payload.is_bookmarked
    if payload.reading_status is not None:
        entry.reading_status = payload.reading_status
    if payload.project_id is not None:
        if payload.project_id == "":
            entry.project_id = None
        else:
            project = (
                db.query(ResearchProject)
                .filter(
                    ResearchProject.id == payload.project_id,
                    ResearchProject.owner_id == auth.user.id,
                )
                .first()
            )
            if project is None:
                raise NotFoundError("Target research project not found.")
            entry.project_id = project.id

    db.commit()
    db.refresh(entry)
    return serialize_library_entry(entry)


@router.delete("/{entry_id}", response_model=MessageResponse)
def delete_library_entry(
    entry_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> MessageResponse:
    entry = (
        db.query(ProjectPaper)
        .filter(ProjectPaper.id == entry_id, ProjectPaper.owner_id == auth.user.id)
        .first()
    )
    if entry is None:
        raise NotFoundError("Library entry not found.")
    db.delete(entry)
    record_audit_log(
        db,
        action="library.entry_removed",
        user_id=auth.user.id,
        resource_type="library_entry",
        resource_id=entry_id,
    )
    db.commit()
    return MessageResponse(message="Paper removed from your library.")
