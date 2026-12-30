"""Conversational research assistant API with strict evidence grounding & citation checks."""

import json
import time
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from services.agent_engine.grounding import (
    SYSTEM_GROUNDED_PROMPT,
    CitationRecord,
    build_prompt_with_untrusted_delimiters,
    synthesize_extractive_answer,
    verify_and_filter_citations,
)
from services.agent_engine.llm.client import LLMClient, build_llm_client
from services.api.core.config import get_settings
from services.api.core.database import get_db
from services.api.core.exceptions import AppError, NotFoundError
from services.api.core.logging import get_logger
from services.api.deps import AuthContext, get_auth_context
from services.api.models.chat import ChatMessage, ChatSession
from services.api.models.investigation import Investigation
from services.api.models.research import ProjectPaper, ResearchPaper, ResearchProject
from services.api.schemas.chat import (
    ChatMessageResponse,
    ChatMessageSendRequest,
    ChatSessionCreateRequest,
    ChatSessionDetailResponse,
    ChatSessionResponse,
    ChatTurnResponse,
)
from services.api.schemas.common import MessageResponse
from services.knowledge_engine.queries import GraphPathEvidence
from services.retrieval_engine.adaptive_rag import run_adaptive_retrieval

router = APIRouter(prefix="/chat", tags=["chat"])
logger = get_logger("graphmind.chat")

_GREETINGS = {"hi", "hey", "hello", "yo", "sup", "hola", "good morning", "good evening"}


def get_llm_client() -> LLMClient | None:
    s = get_settings()
    return build_llm_client(
        provider=s.llm_provider,
        model=s.llm_model,
        api_key=s.llm_api_key,
        base_url=s.llm_base_url,
        azure_endpoint=s.azure_openai_endpoint,
        azure_api_key=s.azure_openai_api_key,
        azure_deployment=s.azure_openai_deployment,
        azure_api_version=s.azure_openai_api_version,
        timeout_seconds=s.llm_timeout_seconds,
    )


def _serialize_session(s: ChatSession) -> ChatSessionResponse:
    paper_ids: list[str] = []
    if s.scope_paper_ids_json:
        try:
            paper_ids = json.loads(s.scope_paper_ids_json)
        except json.JSONDecodeError:
            paper_ids = []
    return ChatSessionResponse(
        id=s.id,
        title=s.title,
        scope_type=s.scope_type,
        project_id=s.project_id,
        paper_ids=paper_ids,
        retrieval_mode_override=s.retrieval_mode_override,
        created_at=s.created_at,
        updated_at=s.updated_at,
    )


def _serialize_message(
    m: ChatMessage,
    strategy_rationale: str | None = None,
    escalated: bool = False,
    graph_paths: list[GraphPathEvidence] | None = None,
) -> ChatMessageResponse:
    citations: list[CitationRecord] = []
    if m.citations_json:
        try:
            raw = json.loads(m.citations_json)
            citations = [CitationRecord.model_validate(c) for c in raw]
        except Exception:
            citations = []
    return ChatMessageResponse(
        id=m.id,
        session_id=m.session_id,
        role=m.role,
        content_md=m.content_md,
        citations=citations,
        retrieval_strategy=m.retrieval_strategy,
        strategy_rationale=strategy_rationale,
        escalated=escalated,
        graph_paths=graph_paths or [],
        evidence_status=m.evidence_status,
        generation_mode=m.generation_mode,
        latency_ms=m.latency_ms,
        created_at=m.created_at,
    )


@router.get("/sessions", response_model=list[ChatSessionResponse])
def list_sessions(
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> list[ChatSessionResponse]:
    rows = (
        db.query(ChatSession)
        .filter(ChatSession.owner_id == auth.user.id)
        .order_by(ChatSession.updated_at.desc())
        .all()
    )
    return [_serialize_session(s) for s in rows]


@router.post("/sessions", response_model=ChatSessionResponse, status_code=status.HTTP_201_CREATED)
def create_session(
    payload: ChatSessionCreateRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> ChatSessionResponse:
    if payload.project_id:
        project = (
            db.query(ResearchProject)
            .filter(
                ResearchProject.id == payload.project_id,
                ResearchProject.owner_id == auth.user.id,
            )
            .first()
        )
        if project is None:
            raise NotFoundError("Research project not found.")

    session = ChatSession(
        owner_id=auth.user.id,
        title=payload.title.strip(),
        scope_type=payload.scope_type,
        project_id=payload.project_id,
        scope_paper_ids_json=json.dumps(payload.paper_ids) if payload.paper_ids else None,
        retrieval_mode_override=payload.retrieval_mode_override,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return _serialize_session(session)


@router.get("/sessions/{session_id}", response_model=ChatSessionDetailResponse)
def get_session(
    session_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> ChatSessionDetailResponse:
    session = (
        db.query(ChatSession)
        .filter(ChatSession.id == session_id, ChatSession.owner_id == auth.user.id)
        .first()
    )
    if session is None:
        raise NotFoundError("Chat session not found.")
    base = _serialize_session(session)
    return ChatSessionDetailResponse(
        **base.model_dump(),
        messages=[_serialize_message(m) for m in session.messages],
    )


@router.delete("/sessions/{session_id}", response_model=MessageResponse)
def delete_session(
    session_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> MessageResponse:
    session = (
        db.query(ChatSession)
        .filter(ChatSession.id == session_id, ChatSession.owner_id == auth.user.id)
        .first()
    )
    if session is None:
        raise NotFoundError("Chat session not found.")
    db.delete(session)
    db.commit()
    return MessageResponse(message="Chat session deleted.")


@router.post("/message", response_model=ChatTurnResponse)
async def send_message(
    payload: ChatMessageSendRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
    llm: LLMClient | None = Depends(get_llm_client),
) -> ChatTurnResponse:
    start = time.perf_counter()

    if payload.session_id:
        session = (
            db.query(ChatSession)
            .filter(ChatSession.id == payload.session_id, ChatSession.owner_id == auth.user.id)
            .first()
        )
        if session is None:
            raise NotFoundError("Chat session not found.")
    else:
        title = payload.question.strip()[:80]
        session = ChatSession(
            owner_id=auth.user.id,
            title=title,
            scope_type=payload.scope_type or ("project" if payload.project_id else "library"),
            project_id=payload.project_id,
            scope_paper_ids_json=json.dumps(payload.paper_ids) if payload.paper_ids else None,
        )
        db.add(session)
        db.flush()

    # Determine authorized scope filters
    scope_paper_ids: list[str] | None = None
    if payload.paper_ids:
        scope_paper_ids = payload.paper_ids
    elif session.scope_paper_ids_json:
        try:
            scope_paper_ids = json.loads(session.scope_paper_ids_json) or None
        except json.JSONDecodeError:
            scope_paper_ids = None

    scope_project_id = payload.project_id or session.project_id
    if scope_project_id:
        exists = (
            db.query(ResearchProject.id)
            .filter(
                ResearchProject.id == scope_project_id,
                ResearchProject.owner_id == auth.user.id,
            )
            .first()
        )
        if exists is None:
            raise NotFoundError("Scoped research project not found.")

    if scope_paper_ids:
        owned_count = (
            db.query(ProjectPaper.id)
            .filter(
                ProjectPaper.owner_id == auth.user.id,
                ProjectPaper.paper_id.in_(scope_paper_ids),
            )
            .count()
        )
        if owned_count == 0:
            raise AppError(
                "EMPTY_SCOPE",
                "None of the selected papers exist in your research library.",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

    user_msg = ChatMessage(
        session_id=session.id,
        owner_id=auth.user.id,
        role="user",
        content_md=payload.question.strip(),
    )
    db.add(user_msg)
    db.flush()

    retrieval_mode = session.retrieval_mode_override or payload.retrieval_mode
    q_clean = payload.question.strip().lower().rstrip("!?.")

    # Friendly response for simple greetings listing the user's actual loaded papers
    if q_clean in _GREETINGS:
        pq = (
            db.query(ResearchPaper.title)
            .join(ProjectPaper, ProjectPaper.paper_id == ResearchPaper.id)
            .filter(ProjectPaper.owner_id == auth.user.id)
        )
        if scope_project_id and not scope_paper_ids:
            pq = pq.filter(ProjectPaper.project_id == scope_project_id)
        if scope_paper_ids:
            pq = pq.filter(ResearchPaper.id.in_(scope_paper_ids))
        titles = [r[0] for r in pq.distinct().limit(5).all()]
        elapsed_ms = int((time.perf_counter() - start) * 1000)
        if titles:
            paper_list = "\n".join(f"- *{t}*" for t in titles)
            greet_md = (
                f"Hello! I have **{len(titles)} paper(s)** available in this scope:\n\n"
                f"{paper_list}\n\n"
                "Try asking:\n"
                "- *What problem do these papers solve?*\n"
                "- *Compare the approaches across these papers.*\n"
                "- *What limitations or challenges are mentioned?*"
            )
        else:
            greet_md = (
                "Hello! There are no papers in this scope yet. Import papers from "
                "**Discover Papers** or upload PDFs in your **Research Library**, then ask "
                "me anything about them!"
            )
        assistant_msg = ChatMessage(
            session_id=session.id,
            owner_id=auth.user.id,
            role="assistant",
            content_md=greet_md,
            citations_json="[]",
            retrieval_strategy="greeting",
            evidence_status="sufficient" if titles else "partial",
            generation_mode="assistant",
            latency_ms=elapsed_ms,
        )
        db.add(assistant_msg)
        db.commit()
        db.refresh(session)
        db.refresh(user_msg)
        db.refresh(assistant_msg)
        return ChatTurnResponse(
            session=_serialize_session(session),
            user_message=_serialize_message(user_msg),
            assistant_message=_serialize_message(assistant_msg),
        )

    adaptive = run_adaptive_retrieval(
        db=db,
        owner_id=auth.user.id,
        question=payload.question,
        requested_mode=retrieval_mode,
        scope_type=session.scope_type,
        project_id=scope_project_id if not scope_paper_ids else None,
        paper_ids=scope_paper_ids,
        top_k=6,
    )
    hits = adaptive.hits
    graph_paths = adaptive.graph_paths
    evidence_status = adaptive.evidence_status
    token_usage: dict[str, int] = {}
    generation_mode = "extractive_no_llm"

    if llm is not None and evidence_status != "insufficient":
        user_prompt, allowed_citations = build_prompt_with_untrusted_delimiters(
            payload.question, hits
        )
        if graph_paths:
            graph_block = "\n".join(f"- {gp.summary}" for gp in graph_paths[:8])
            user_prompt = (
                "<knowledge_graph_paths>\n" + graph_block + "\n</knowledge_graph_paths>\n\n"
                + user_prompt
            )
        try:
            llm_resp = await llm.generate_text(
                system_prompt=SYSTEM_GROUNDED_PROMPT,
                user_prompt=user_prompt,
            )
            answer_md, verified_citations, _stripped = verify_and_filter_citations(
                llm_resp.text, allowed_citations
            )
            generation_mode = f"llm:{llm_resp.provider}"
            token_usage = {
                "prompt_tokens": llm_resp.prompt_tokens,
                "completion_tokens": llm_resp.completion_tokens,
            }
            citations = verified_citations
        except Exception as exc:
            err_tag = type(exc).__name__
            status_hint = ""
            if hasattr(exc, "response") and getattr(exc, "response", None) is not None:
                code = getattr(exc.response, "status_code", None)
                if code:
                    status_hint = f" HTTP {code}"
            logger.warning(
                "llm_generation_failed",
                provider=llm.provider_name,
                error=str(exc)[:300],
            )
            transient = status_hint.strip() in {
                "HTTP 429",
                "HTTP 500",
                "HTTP 502",
                "HTTP 503",
                "HTTP 504",
            }
            fallback_header = (
                f"*The AI model was temporarily busy ({status_hint.strip()}) after retrying. "
                "Showing verified source excerpts below — try sending your question again "
                "in a moment.*"
                if transient
                else (
                    f"*Note: LLM call failed ({err_tag}{status_hint}); showing verified source "
                    "excerpts below.*"
                )
            )
            answer_md, citations, evidence_status = synthesize_extractive_answer(
                payload.question, hits, header=fallback_header
            )
            generation_mode = f"extractive_fallback ({err_tag}{status_hint})"[:80]
    else:
        answer_md, citations, evidence_status = synthesize_extractive_answer(payload.question, hits)

    elapsed_ms = int((time.perf_counter() - start) * 1000)

    # Persist Adaptive GraphRAG investigation telemetry
    db.add(
        Investigation(
            owner_id=auth.user.id,
            project_id=scope_project_id,
            workflow_type="adaptive_qa",
            query_text=payload.question.strip(),
            status="completed",
            selected_strategy=adaptive.final_strategy,
            initial_strategy=adaptive.initial_strategy,
            strategy_rationale=adaptive.strategy_rationale,
            escalated=adaptive.escalated,
            candidate_count=adaptive.candidate_count,
            final_evidence_count=len(citations),
            graph_paths_json=json.dumps([gp.model_dump() for gp in graph_paths])
            if graph_paths
            else None,
            total_tokens=sum(token_usage.values()),
            total_latency_ms=elapsed_ms,
            completed_at=datetime.now(UTC),
        )
    )

    assistant_msg = ChatMessage(
        session_id=session.id,
        owner_id=auth.user.id,
        role="assistant",
        content_md=answer_md,
        citations_json=json.dumps([c.model_dump() for c in citations]),
        retrieval_strategy=adaptive.final_strategy,
        evidence_status=evidence_status,
        generation_mode=generation_mode[:80],
        latency_ms=elapsed_ms,
        token_usage_json=json.dumps(token_usage) if token_usage else None,
    )
    db.add(assistant_msg)
    db.commit()
    db.refresh(session)
    db.refresh(user_msg)
    db.refresh(assistant_msg)

    return ChatTurnResponse(
        session=_serialize_session(session),
        user_message=_serialize_message(user_msg),
        assistant_message=_serialize_message(
            assistant_msg,
            strategy_rationale=adaptive.strategy_rationale,
            escalated=adaptive.escalated,
            graph_paths=graph_paths,
        ),
    )
