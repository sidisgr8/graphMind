"""Dashboard summary route backed exclusively by real database counts."""

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from services.api.core.database import get_db
from services.api.deps import AuthContext, get_auth_context
from services.api.models.chat import ChatMessage
from services.api.models.discovery_outputs import GeneratedReport, LiteratureReview
from services.api.models.research import ProjectPaper, ResearchProject
from services.api.routes.projects import _attach_paper_counts
from services.api.schemas.dashboard import DashboardCounts, DashboardSummaryResponse

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/summary", response_model=DashboardSummaryResponse)
def get_dashboard_summary(
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> DashboardSummaryResponse:
    owner_id = auth.user.id
    project_count = (
        db.query(func.count(ResearchProject.id))
        .filter(ResearchProject.owner_id == owner_id)
        .scalar()
        or 0
    )
    papers_count = (
        db.query(func.count(func.distinct(ProjectPaper.paper_id)))
        .filter(ProjectPaper.owner_id == owner_id)
        .scalar()
        or 0
    )
    investigations_count = (
        db.query(func.count(ChatMessage.id))
        .filter(ChatMessage.owner_id == owner_id, ChatMessage.role == "assistant")
        .scalar()
        or 0
    )
    reviews_count = (
        db.query(func.count(LiteratureReview.id))
        .filter(LiteratureReview.owner_id == owner_id)
        .scalar()
        or 0
    )
    reports_count = (
        db.query(func.count(GeneratedReport.id))
        .filter(GeneratedReport.owner_id == owner_id)
        .scalar()
        or 0
    )
    recent_projects = (
        db.query(ResearchProject)
        .filter(ResearchProject.owner_id == owner_id)
        .order_by(ResearchProject.updated_at.desc())
        .limit(6)
        .all()
    )
    return DashboardSummaryResponse(
        counts=DashboardCounts(
            projects=int(project_count),
            papers_collected=int(papers_count),
            investigations=int(investigations_count),
            literature_reviews=int(reviews_count),
            reports=int(reports_count),
        ),
        recent_projects=_attach_paper_counts(db, recent_projects),
        platform_phase=8,
    )
