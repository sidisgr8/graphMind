"""LangGraph-compatible typed state workflow orchestrator for GraphMind specialist agents.

Executes specialist nodes sequentially with conditional routing, error capture, and
persisted step-by-step traces in `agent_execution_logs`.
"""

import json
import time
from datetime import UTC, datetime
from typing import Literal

from pydantic import BaseModel
from sqlalchemy.orm import Session

from services.agent_engine.agents.contracts import (
    CritiqueReport,
    DiscoveryPlan,
    EvidenceBundle,
    GraphSummaryDelta,
    ResearchOpportunitySet,
)
from services.agent_engine.agents.specialists import (
    CriticalReviewAgent,
    KnowledgeGraphAgent,
    ResearchDiscoveryAgent,
    ResearchIdeaAgent,
    RetrievalAgent,
)
from services.api.models.investigation import AgentExecutionLog, Investigation


class WorkflowResult(BaseModel):
    investigation_id: str
    workflow_type: Literal["research_investigation", "opportunity_discovery"]
    status: str
    discovery_plan: DiscoveryPlan | None = None
    evidence_bundle: EvidenceBundle | None = None
    graph_summary: GraphSummaryDelta | None = None
    critique: CritiqueReport | None = None
    opportunities: ResearchOpportunitySet | None = None
    total_latency_ms: int = 0
    steps_executed: list[str] = []


def _record_step(
    db: Session,
    investigation_id: str,
    owner_id: str,
    agent_name: str,
    step_order: int,
    input_summary: dict[str, object],
    output_obj: BaseModel | None,
    latency_ms: int,
    status: str = "completed",
    error_message: str | None = None,
) -> None:
    db.add(
        AgentExecutionLog(
            investigation_id=investigation_id,
            owner_id=owner_id,
            agent_name=agent_name,
            step_order=step_order,
            input_summary_json=json.dumps(input_summary),
            output_json=output_obj.model_dump_json() if output_obj else None,
            status=status,
            error_message=error_message,
            latency_ms=latency_ms,
        )
    )
    db.flush()


def run_multi_agent_workflow(
    db: Session,
    owner_id: str,
    query: str,
    workflow_type: Literal["research_investigation", "opportunity_discovery"] = (
        "research_investigation"
    ),
    project_id: str | None = None,
    paper_ids: list[str] | None = None,
) -> WorkflowResult:
    overall_start = time.perf_counter()

    inv = Investigation(
        owner_id=owner_id,
        project_id=project_id,
        workflow_type=workflow_type,
        query_text=query.strip(),
        status="running",
        selected_strategy="multi_agent_adaptive_graphrag",
        strategy_rationale=f"Coordinated LangGraph-style workflow: {workflow_type}.",
    )
    db.add(inv)
    db.flush()

    discovery_agent = ResearchDiscoveryAgent()
    retrieval_agent = RetrievalAgent()
    graph_agent = KnowledgeGraphAgent()
    critic_agent = CriticalReviewAgent()
    idea_agent = ResearchIdeaAgent()

    steps_executed: list[str] = []
    step_order = 1

    discovery_plan: DiscoveryPlan | None = None
    evidence_bundle: EvidenceBundle | None = None
    graph_summary: GraphSummaryDelta | None = None
    critique: CritiqueReport | None = None
    opportunities: ResearchOpportunitySet | None = None

    try:
        if workflow_type == "research_investigation":
            # Step 1: Discovery planning
            t0 = time.perf_counter()
            discovery_plan = discovery_agent.run(topic=query)
            _record_step(
                db,
                inv.id,
                owner_id,
                discovery_agent.name,
                step_order,
                {"topic": query},
                discovery_plan,
                int((time.perf_counter() - t0) * 1000),
            )
            steps_executed.append(discovery_agent.name)
            step_order += 1

            # Step 2: Adaptive GraphRAG evidence retrieval
            t0 = time.perf_counter()
            evidence_bundle = retrieval_agent.run(
                db=db,
                owner_id=owner_id,
                query=query,
                project_id=project_id,
                paper_ids=paper_ids,
            )
            _record_step(
                db,
                inv.id,
                owner_id,
                retrieval_agent.name,
                step_order,
                {"query": query, "project_id": project_id},
                evidence_bundle,
                int((time.perf_counter() - t0) * 1000),
            )
            steps_executed.append(retrieval_agent.name)
            step_order += 1
            inv.selected_strategy = evidence_bundle.strategy
            inv.escalated = evidence_bundle.escalated
            inv.final_evidence_count = len(evidence_bundle.passages)

        # Step 3: Knowledge graph coverage summary
        t0 = time.perf_counter()
        graph_summary = graph_agent.run(db=db, owner_id=owner_id, project_id=project_id)
        _record_step(
            db,
            inv.id,
            owner_id,
            graph_agent.name,
            step_order,
            {"project_id": project_id},
            graph_summary,
            int((time.perf_counter() - t0) * 1000),
        )
        steps_executed.append(graph_agent.name)
        step_order += 1

        # Step 4: Critical review & contradiction audit
        t0 = time.perf_counter()
        critique = critic_agent.run(
            db=db,
            owner_id=owner_id,
            evidence=evidence_bundle,
            project_id=project_id,
        )
        _record_step(
            db,
            inv.id,
            owner_id,
            critic_agent.name,
            step_order,
            {"project_id": project_id, "has_evidence": evidence_bundle is not None},
            critique,
            int((time.perf_counter() - t0) * 1000),
        )
        steps_executed.append(critic_agent.name)
        step_order += 1

        # Step 5: Research gap & hypothesis synthesis
        t0 = time.perf_counter()
        opportunities = idea_agent.run(db=db, owner_id=owner_id, project_id=project_id)
        _record_step(
            db,
            inv.id,
            owner_id,
            idea_agent.name,
            step_order,
            {"project_id": project_id},
            opportunities,
            int((time.perf_counter() - t0) * 1000),
        )
        steps_executed.append(idea_agent.name)

        total_ms = int((time.perf_counter() - overall_start) * 1000)
        result = WorkflowResult(
            investigation_id=inv.id,
            workflow_type=workflow_type,
            status="completed",
            discovery_plan=discovery_plan,
            evidence_bundle=evidence_bundle,
            graph_summary=graph_summary,
            critique=critique,
            opportunities=opportunities,
            total_latency_ms=total_ms,
            steps_executed=steps_executed,
        )
        inv.status = "completed"
        inv.total_latency_ms = total_ms
        inv.result_json = result.model_dump_json()
        inv.completed_at = datetime.now(UTC)
        db.commit()
        return result
    except Exception as exc:
        inv.status = "failed"
        inv.completed_at = datetime.now(UTC)
        _record_step(
            db,
            inv.id,
            owner_id,
            "Orchestrator",
            step_order,
            {"query": query},
            None,
            int((time.perf_counter() - overall_start) * 1000),
            status="failed",
            error_message=str(exc)[:500],
        )
        db.commit()
        raise
