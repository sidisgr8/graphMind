"""Research paper comparison matrix endpoints."""

import json

from fastapi import APIRouter, Depends, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from services.api.core.database import get_db
from services.api.core.exceptions import AppError, NotFoundError
from services.api.deps import AuthContext, get_auth_context
from services.api.models.chat import PaperComparison
from services.api.models.document import PaperMetadata
from services.api.models.research import ProjectPaper, ResearchPaper
from services.api.schemas.chat import ComparisonCreateRequest, ComparisonResponse
from services.api.schemas.common import MessageResponse
from services.report_engine.comparison import (
    ComparisonMatrix,
    _short_paper_name,
    build_comparison_matrix,
    serialize_comparison_warnings,
)

router = APIRouter(prefix="/comparisons", tags=["comparisons"])


def _serialize_comparison(comp: PaperComparison) -> ComparisonResponse:
    return ComparisonResponse(
        id=comp.id,
        title=comp.title,
        project_id=comp.project_id,
        paper_ids=json.loads(comp.paper_ids_json),
        matrix=ComparisonMatrix.model_validate_json(comp.matrix_json),
        created_at=comp.created_at,
        updated_at=comp.updated_at,
    )


@router.get("", response_model=list[ComparisonResponse])
def list_comparisons(
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> list[ComparisonResponse]:
    rows = (
        db.query(PaperComparison)
        .filter(PaperComparison.owner_id == auth.user.id)
        .order_by(PaperComparison.updated_at.desc())
        .all()
    )
    return [_serialize_comparison(r) for r in rows]


@router.post("", response_model=ComparisonResponse, status_code=status.HTTP_201_CREATED)
def create_comparison(
    payload: ComparisonCreateRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> ComparisonResponse:
    unique_ids = list(dict.fromkeys(payload.paper_ids))
    if len(unique_ids) < 2:
        raise AppError("NEED_TWO_PAPERS", "Select at least two distinct papers to compare.")

    # Verify every selected paper is accessible to the user (public or owned private upload)
    # AND present in the user's library
    library_paper_ids = {
        row[0]
        for row in db.query(ProjectPaper.paper_id)
        .filter(
            ProjectPaper.owner_id == auth.user.id,
            ProjectPaper.paper_id.in_(unique_ids),
        )
        .all()
    }
    papers = (
        db.query(ResearchPaper)
        .filter(
            ResearchPaper.id.in_(unique_ids),
            or_(
                ResearchPaper.is_private_upload.is_(False),
                ResearchPaper.owner_id == auth.user.id,
            ),
        )
        .all()
    )
    by_id = {p.id: p for p in papers if p.id in library_paper_ids}
    ordered_papers = [by_id[pid] for pid in unique_ids if pid in by_id]
    if len(ordered_papers) < 2:
        raise NotFoundError("At least two selected papers must be in your research library.")

    meta_rows = (
        db.query(PaperMetadata).filter(PaperMetadata.paper_id.in_(list(by_id.keys()))).all()
    )
    meta_map = {m.paper_id: m for m in meta_rows}
    matrix = build_comparison_matrix(ordered_papers, meta_map)

    names = [_short_paper_name(p.title) for p in ordered_papers[:3]]
    suffix = f" (+{len(ordered_papers) - 3} more)" if len(ordered_papers) > 3 else ""
    default_title = f"{' vs '.join(names)}{suffix}"
    title = payload.title or default_title
    comp = PaperComparison(
        owner_id=auth.user.id,
        project_id=payload.project_id,
        title=title[:200],
        paper_ids_json=json.dumps([p.id for p in ordered_papers]),
        matrix_json=matrix.model_dump_json(),
        warnings_json=serialize_comparison_warnings(matrix.warnings),
    )
    db.add(comp)
    db.commit()
    db.refresh(comp)
    return _serialize_comparison(comp)


@router.get("/{comparison_id}", response_model=ComparisonResponse)
def get_comparison(
    comparison_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> ComparisonResponse:
    comp = (
        db.query(PaperComparison)
        .filter(PaperComparison.id == comparison_id, PaperComparison.owner_id == auth.user.id)
        .first()
    )
    if comp is None:
        raise NotFoundError("Paper comparison not found.")
    return _serialize_comparison(comp)


@router.delete("/{comparison_id}", response_model=MessageResponse)
def delete_comparison(
    comparison_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> MessageResponse:
    comp = (
        db.query(PaperComparison)
        .filter(PaperComparison.id == comparison_id, PaperComparison.owner_id == auth.user.id)
        .first()
    )
    if comp is None:
        raise NotFoundError("Paper comparison not found.")
    db.delete(comp)
    db.commit()
    return MessageResponse(message="Comparison deleted.")
