"""Research projects CRUD API with strict owner isolation."""

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from services.api.core.database import get_db
from services.api.core.exceptions import NotFoundError
from services.api.deps import AuthContext, get_auth_context, record_audit_log
from services.api.models.research import ProjectPaper, ResearchProject
from services.api.schemas.common import MessageResponse, PaginatedResponse
from services.api.schemas.project import (
    ProjectCreateRequest,
    ProjectResponse,
    ProjectUpdateRequest,
)

router = APIRouter(prefix="/projects", tags=["projects"])


def _attach_paper_counts(db: Session, projects: list[ResearchProject]) -> list[ProjectResponse]:
    if not projects:
        return []
    project_ids = [p.id for p in projects]
    rows = (
        db.query(ProjectPaper.project_id, func.count(ProjectPaper.id))
        .filter(ProjectPaper.project_id.in_(project_ids))
        .group_by(ProjectPaper.project_id)
        .all()
    )
    counts = {pid: count for pid, count in rows}
    responses: list[ProjectResponse] = []
    for p in projects:
        item = ProjectResponse.model_validate(p)
        item.paper_count = int(counts.get(p.id, 0))
        responses.append(item)
    return responses


@router.get("", response_model=PaginatedResponse[ProjectResponse])
def list_projects(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    status_filter: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, max_length=120),
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> PaginatedResponse[ProjectResponse]:
    query = db.query(ResearchProject).filter(ResearchProject.owner_id == auth.user.id)
    if status_filter in {"active", "archived"}:
        query = query.filter(ResearchProject.status == status_filter)
    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            ResearchProject.title.ilike(term) | ResearchProject.domain.ilike(term)
        )

    total = query.count()
    projects = (
        query.order_by(ResearchProject.updated_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return PaginatedResponse(
        items=_attach_paper_counts(db, projects),
        total=total,
        page=page,
        page_size=page_size,
    )


@router.post("", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectCreateRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> ProjectResponse:
    project = ResearchProject(
        owner_id=auth.user.id,
        title=payload.title.strip(),
        description=payload.description.strip() if payload.description else None,
        research_question=payload.research_question.strip() if payload.research_question else None,
        domain=payload.domain.strip() if payload.domain else None,
    )
    db.add(project)
    db.flush()
    record_audit_log(
        db,
        action="project.created",
        user_id=auth.user.id,
        resource_type="project",
        resource_id=project.id,
    )
    db.commit()
    db.refresh(project)
    return ProjectResponse.model_validate(project)


@router.get("/{project_id}", response_model=ProjectResponse)
def get_project(
    project_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> ProjectResponse:
    project = (
        db.query(ResearchProject)
        .filter(ResearchProject.id == project_id, ResearchProject.owner_id == auth.user.id)
        .first()
    )
    if project is None:
        raise NotFoundError("Research project not found.")
    return _attach_paper_counts(db, [project])[0]


@router.patch("/{project_id}", response_model=ProjectResponse)
def update_project(
    project_id: str,
    payload: ProjectUpdateRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> ProjectResponse:
    project = (
        db.query(ResearchProject)
        .filter(ResearchProject.id == project_id, ResearchProject.owner_id == auth.user.id)
        .first()
    )
    if project is None:
        raise NotFoundError("Research project not found.")

    if payload.title is not None:
        project.title = payload.title.strip()
    if payload.description is not None:
        project.description = payload.description.strip() or None
    if payload.research_question is not None:
        project.research_question = payload.research_question.strip() or None
    if payload.domain is not None:
        project.domain = payload.domain.strip() or None
    if payload.status is not None:
        project.status = payload.status

    record_audit_log(
        db,
        action="project.updated",
        user_id=auth.user.id,
        resource_type="project",
        resource_id=project.id,
    )
    db.commit()
    db.refresh(project)
    return _attach_paper_counts(db, [project])[0]


@router.delete("/{project_id}", response_model=MessageResponse)
def delete_project(
    project_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> MessageResponse:
    project = (
        db.query(ResearchProject)
        .filter(ResearchProject.id == project_id, ResearchProject.owner_id == auth.user.id)
        .first()
    )
    if project is None:
        raise NotFoundError("Research project not found.")
    db.delete(project)
    record_audit_log(
        db,
        action="project.deleted",
        user_id=auth.user.id,
        resource_type="project",
        resource_id=project_id,
    )
    db.commit()
    return MessageResponse(message="Research project deleted.")
