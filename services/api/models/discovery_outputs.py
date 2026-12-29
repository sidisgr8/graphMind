"""Phase 8 models: literature reviews, research gaps, hypotheses, experiments, and reports."""

from sqlalchemy import ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from services.api.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class LiteratureReview(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "literature_reviews"

    owner_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    project_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("research_projects.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    topic: Mapped[str] = mapped_column(String(300), nullable=False)
    date_from: Mapped[int | None] = mapped_column(Integer, nullable=True)
    date_to: Mapped[int | None] = mapped_column(Integer, nullable=True)
    depth: Mapped[str] = mapped_column(String(24), default="standard", nullable=False)
    paper_ids_json: Mapped[str] = mapped_column(Text, nullable=False)
    sections_json: Mapped[str] = mapped_column(Text, nullable=False)
    references_json: Mapped[str] = mapped_column(Text, nullable=False)
    disclaimer: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="completed", nullable=False)


class ResearchGap(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "research_gaps"

    owner_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    project_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("research_projects.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    gap_type: Mapped[str] = mapped_column(String(48), nullable=False)
    statement: Mapped[str] = mapped_column(Text, nullable=False)
    supporting_paper_ids_json: Mapped[str] = mapped_column(Text, nullable=False)
    supporting_evidence_json: Mapped[str] = mapped_column(Text, nullable=False)
    contradicting_evidence_json: Mapped[str] = mapped_column(Text, nullable=False)
    rationale: Mapped[str] = mapped_column(Text, nullable=False)
    confidence: Mapped[str] = mapped_column(String(16), default="medium", nullable=False)
    limitations_note: Mapped[str] = mapped_column(Text, nullable=False)
    suggested_searches_json: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="open", nullable=False)


class Hypothesis(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "hypotheses"

    owner_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    project_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("research_projects.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    gap_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("research_gaps.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    statement: Mapped[str] = mapped_column(Text, nullable=False)
    motivation: Mapped[str] = mapped_column(Text, nullable=False)
    supporting_papers_json: Mapped[str] = mapped_column(Text, nullable=False)
    methodologies_json: Mapped[str] = mapped_column(Text, nullable=False)
    suggested_datasets_json: Mapped[str] = mapped_column(Text, nullable=False)
    evaluation_metrics_json: Mapped[str] = mapped_column(Text, nullable=False)
    feasibility_note: Mapped[str] = mapped_column(Text, nullable=False)
    limitations_note: Mapped[str] = mapped_column(Text, nullable=False)
    novelty_warning: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="draft", nullable=False)


class ExperimentPlan(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "experiment_plans"

    owner_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    project_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("research_projects.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    hypothesis_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("hypotheses.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    objective: Mapped[str] = mapped_column(Text, nullable=False)
    independent_vars_json: Mapped[str] = mapped_column(Text, nullable=False)
    dependent_vars_json: Mapped[str] = mapped_column(Text, nullable=False)
    baselines_json: Mapped[str] = mapped_column(Text, nullable=False)
    datasets_json: Mapped[str] = mapped_column(Text, nullable=False)
    metrics_json: Mapped[str] = mapped_column(Text, nullable=False)
    procedure_md: Mapped[str] = mapped_column(Text, nullable=False)
    expected_challenges_json: Mapped[str] = mapped_column(Text, nullable=False)
    reproducibility_json: Mapped[str] = mapped_column(Text, nullable=False)
    code_template_py: Mapped[str] = mapped_column(Text, nullable=False)


class ExperimentResult(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "experiment_results"

    experiment_plan_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("experiment_plans.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    owner_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    config_json: Mapped[str] = mapped_column(Text, nullable=False)
    metrics_result_json: Mapped[str] = mapped_column(Text, nullable=False)
    notes_md: Mapped[str | None] = mapped_column(Text, nullable=True)
    execution_mode: Mapped[str] = mapped_column(String(32), default="manual_entry", nullable=False)


class GeneratedReport(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "generated_reports"

    owner_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    project_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("research_projects.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    report_type: Mapped[str] = mapped_column(String(40), nullable=False)
    source_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    content_md: Mapped[str] = mapped_column(Text, nullable=False)
    structured_json: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="ready", nullable=False)
