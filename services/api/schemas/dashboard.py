"""Dashboard summary schema backed purely by real database counts."""

from pydantic import BaseModel

from services.api.schemas.project import ProjectResponse


class DashboardCounts(BaseModel):
    projects: int
    papers_collected: int
    investigations: int
    literature_reviews: int
    reports: int


class DashboardSummaryResponse(BaseModel):
    counts: DashboardCounts
    recent_projects: list[ProjectResponse]
    platform_phase: int = 1
