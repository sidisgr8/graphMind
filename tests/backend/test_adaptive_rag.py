"""Tests for Phase 6 Adaptive GraphRAG router, reranker, escalation, and telemetry logging."""

from pathlib import Path

import fitz
from fastapi.testclient import TestClient

from services.api.models.investigation import Investigation
from services.api.routes.chat import get_llm_client
from services.api.routes.documents import get_storage
from services.document_engine.storage import LocalPrivateStorage
from services.retrieval_engine.adaptive_rag import classify_query_complexity, rerank_hits
from services.retrieval_engine.indexing.index import ChunkSearchHit
from tests.backend.conftest import register_user


def _pdf(title: str, body: str) -> bytes:
    doc = fitz.open()
    doc.set_metadata({"title": title, "author": "Ada Lovelace"})
    page = doc.new_page()
    page.insert_text((50, 60), f"{title}\n\n{body}", fontsize=11)
    raw = doc.tobytes()
    doc.close()
    return raw


def test_query_complexity_router_distinguishes_tiers() -> None:
    simple = classify_query_complexity("What is this?", scope_type="paper", scope_paper_count=1)
    assert simple.strategy == "vector"

    filtered = classify_query_complexity(
        "Which metric does BERT report on SQuAD?", scope_type="library"
    )
    assert filtered.strategy == "hybrid"

    multihop = classify_query_complexity(
        "Which approaches improve upon BERT on the same datasets, and what limitations "
        "do later studies identify?",
        scope_type="library",
    )
    assert multihop.strategy == "adaptive_graphrag"
    assert multihop.complexity_score >= 0.55


def test_reranker_promotes_phrase_and_coverage_match() -> None:
    h_low = ChunkSearchHit(
        chunk_id="c1",
        paper_id="p1",
        paper_title="P1",
        section_heading="Appendix",
        page_start=9,
        page_end=9,
        content="General discussion of training schedules and optimizers.",
        score=2.0,
        bm25_score=1.0,
        vector_score=0.3,
        retrieval_sources=["bm25"],
    )
    h_high = ChunkSearchHit(
        chunk_id="c2",
        paper_id="p1",
        paper_title="P1",
        section_heading="Limitations",
        page_start=5,
        page_end=5,
        content="A major drawback is entity extraction errors causing graph noise.",
        score=1.8,
        bm25_score=0.9,
        vector_score=0.3,
        retrieval_sources=["bm25"],
    )
    ranked = rerank_hits("entity extraction errors", [h_low, h_high], top_k=2)
    assert ranked[0].chunk_id == "c2"


def test_adaptive_graphrag_chat_returns_graph_paths_and_persists_telemetry(
    client: TestClient, db_session, tmp_path: Path  # type: ignore[no-untyped-def]
) -> None:
    storage = LocalPrivateStorage(str(tmp_path / "storage"))
    client.app.dependency_overrides[get_storage] = lambda: storage  # type: ignore[attr-defined]
    client.app.dependency_overrides[get_llm_client] = lambda: None  # type: ignore[attr-defined]
    try:
        alice_data, alice_headers = register_user(
            client, email="alice.a@example.edu", full_name="Alice A"
        )
        alice_id = alice_data["user"]["id"]

        p1 = _pdf(
            "Paper One BERT",
            "Abstract\nWe evaluate BERT on HotpotQA using F1 metric.\n\n"
            "Limitations\nA key limitation is sensitivity to chunk overlap.",
        )
        p2 = _pdf(
            "Paper Two GraphRAG",
            "Abstract\nWe compare GraphRAG and BERT on HotpotQA using Exact Match.\n\n"
            "Limitations\nGraph construction cost increases on long documents.",
        )
        client.post(
            "/api/v1/library/upload",
            headers=alice_headers,
            files={"files": ("p1.pdf", p1, "application/pdf")},
        )
        client.post(
            "/api/v1/library/upload",
            headers=alice_headers,
            files={"files": ("p2.pdf", p2, "application/pdf")},
        )

        # Multi-hop adaptive query routes to adaptive_graphrag & returns graph paths
        res = client.post(
            "/api/v1/chat/message",
            headers=alice_headers,
            json={
                "question": (
                    "Compare limitations across papers that evaluate BERT on the same datasets."
                ),
                "retrieval_mode": "adaptive",
            },
        )
        assert res.status_code == 200
        am = res.json()["assistant_message"]
        assert am["retrieval_strategy"] == "adaptive_graphrag"
        assert am["strategy_rationale"] is not None
        assert len(am["graph_paths"]) >= 1

        # Verify Investigation telemetry row persisted for Alice
        inv = (
            db_session.query(Investigation)
            .filter(Investigation.owner_id == alice_id)
            .all()
        )
        assert len(inv) == 1
        assert inv[0].selected_strategy == "adaptive_graphrag"
        assert inv[0].workflow_type == "adaptive_qa"
    finally:
        client.app.dependency_overrides.pop(get_storage, None)  # type: ignore[attr-defined]
        client.app.dependency_overrides.pop(get_llm_client, None)  # type: ignore[attr-defined]
