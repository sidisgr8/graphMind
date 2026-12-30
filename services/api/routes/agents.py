"""Multi-agent investigation & execution trace REST routes."""

import json
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from services.agent_engine.workflows.orchestrator import WorkflowResult, run_multi_agent_workflow
from services.api.core.database import get_db
from services.api.core.exceptions import NotFoundError
from services.api.deps import AuthContext, get_auth_context
from services.api.models.investigation import AgentExecutionLog, Investigation
from services.api.schemas.common import MessageResponse

router = APIRouter(prefix="/agents", tags=["agents"])


class InvestigateRequest(BaseModel):
    query: str = Field(min_length=2, max_length=1500)
    workflow_type: Literal["research_investigation", "opportunity_discovery"] = (
        "research_investigation"
    )
    project_id: str | None = None
    paper_ids: list[str] | None = None


class InvestigationSummary(BaseModel):
    id: str
    workflow_type: str
    query_text: str
    status: str
    selected_strategy: str
    escalated: bool
    total_latency_ms: int
    created_at: datetime


class AgentStepTrace(BaseModel):
    id: str
    agent_name: str
    step_order: int
    status: str
    latency_ms: int
    input_summary: dict[str, object]
    output: dict[str, object] | None = None
    error_message: str | None = None
    created_at: datetime


class InvestigationTraceResponse(BaseModel):
    investigation: InvestigationSummary
    steps: list[AgentStepTrace]


@router.post("/investigate", response_model=WorkflowResult)
def trigger_investigation(
    payload: InvestigateRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> WorkflowResult:
    return run_multi_agent_workflow(
        db=db,
        owner_id=auth.user.id,
        query=payload.query,
        workflow_type=payload.workflow_type,
        project_id=payload.project_id,
        paper_ids=payload.paper_ids,
    )


@router.get("/investigations", response_model=list[InvestigationSummary])
def list_investigations(
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> list[InvestigationSummary]:
    rows = (
        db.query(Investigation)
        .filter(Investigation.owner_id == auth.user.id)
        .order_by(Investigation.created_at.desc())
        .limit(50)
        .all()
    )
    return [
        InvestigationSummary(
            id=r.id,
            workflow_type=r.workflow_type,
            query_text=r.query_text,
            status=r.status,
            selected_strategy=r.selected_strategy,
            escalated=r.escalated,
            total_latency_ms=r.total_latency_ms,
            created_at=r.created_at,
        )
        for r in rows
    ]


@router.get("/investigations/{investigation_id}/trace", response_model=InvestigationTraceResponse)
def get_investigation_trace(
    investigation_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> InvestigationTraceResponse:
    inv = (
        db.query(Investigation)
        .filter(Investigation.id == investigation_id, Investigation.owner_id == auth.user.id)
        .first()
    )
    if inv is None:
        raise NotFoundError("Investigation not found.")
    logs = (
        db.query(AgentExecutionLog)
        .filter(
            AgentExecutionLog.investigation_id == inv.id,
            AgentExecutionLog.owner_id == auth.user.id,
        )
        .order_by(AgentExecutionLog.step_order.asc())
        .all()
    )
    steps: list[AgentStepTrace] = []
    for log in logs:
        steps.append(
            AgentStepTrace(
                id=log.id,
                agent_name=log.agent_name,
                step_order=log.step_order,
                status=log.status,
                latency_ms=log.latency_ms,
                input_summary=json.loads(log.input_summary_json) if log.input_summary_json else {},
                output=json.loads(log.output_json) if log.output_json else None,
                error_message=log.error_message,
                created_at=log.created_at,
            )
        )
    return InvestigationTraceResponse(
        investigation=InvestigationSummary(
            id=inv.id,
            workflow_type=inv.workflow_type,
            query_text=inv.query_text,
            status=inv.status,
            selected_strategy=inv.selected_strategy,
            escalated=inv.escalated,
            total_latency_ms=inv.total_latency_ms,
            created_at=inv.created_at,
        ),
        steps=steps,
    )


@router.delete("/investigations/{investigation_id}", response_model=MessageResponse)
def delete_investigation(
    investigation_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> MessageResponse:
    inv = (
        db.query(Investigation)
        .filter(Investigation.id == investigation_id, Investigation.owner_id == auth.user.id)
        .first()
    )
    if inv is None:
        raise NotFoundError("Investigation not found.")
    db.delete(inv)
    db.commit()
    return MessageResponse(message="Investigation deleted.")
