"""Tests for Phase 7 Multi-Agent Research Orchestration & execution trace logging."""

from pathlib import Path

import fitz
from fastapi.testclient import TestClient

from services.api.routes.documents import get_storage
from services.document_engine.storage import LocalPrivateStorage
from tests.backend.conftest import register_user


def _pdf(title: str, body: str) -> bytes:
    doc = fitz.open()
    doc.set_metadata({"title": title, "author": "Ada Lovelace"})
    page = doc.new_page()
    page.insert_text((50, 60), f"{title}\n\n{body}", fontsize=11)
    raw = doc.tobytes()
    doc.close()
    return raw


def test_multi_agent_investigation_traces_critique_and_isolation(
    client: TestClient, tmp_path: Path
) -> None:
    storage = LocalPrivateStorage(str(tmp_path / "storage"))
    client.app.dependency_overrides[get_storage] = lambda: storage  # type: ignore[attr-defined]
    try:
        _, alice_headers = register_user(
            client, email="alice.m@example.edu", full_name="Alice M"
        )
        p1 = _pdf(
            "Study One",
            "Abstract\nWe evaluate BERT on HotpotQA using F1 metric.\n\n"
            "Limitations\nA key limitation is high retrieval latency and computational cost.",
        )
        p2 = _pdf(
            "Study Two",
            "Abstract\nWe evaluate GraphRAG on SciFact using Accuracy.\n\n"
            "Limitations\nA limitation is latency under constrained budgets.",
        )
        client.post(
            "/api/v1/library/upload",
            headers=alice_headers,
            files={"files": ("s1.pdf", p1, "application/pdf")},
        )
        client.post(
            "/api/v1/library/upload",
            headers=alice_headers,
            files={"files": ("s2.pdf", p2, "application/pdf")},
        )

        inv_res = client.post(
            "/api/v1/agents/investigate",
            headers=alice_headers,
            json={
                "query": "Compare limitations and latency tradeoffs across RAG papers",
                "workflow_type": "research_investigation",
            },
        )
        assert inv_res.status_code == 200, inv_res.text
        data = inv_res.json()
        assert data["status"] == "completed"
        assert data["steps_executed"] == [
            "ResearchDiscoveryAgent",
            "RetrievalAgent",
            "KnowledgeGraphAgent",
            "CriticalReviewAgent",
            "ResearchIdeaAgent",
        ]
        assert len(data["critique"]["contradictions"]) >= 1
        assert len(data["opportunities"]["gaps"]) >= 1
        assert len(data["opportunities"]["hypotheses"]) >= 1
        assert "novelty" in data["opportunities"]["hypotheses"][0]["novelty_warning"].lower()

        inv_id = data["investigation_id"]
        trace = client.get(f"/api/v1/agents/investigations/{inv_id}/trace")
        assert trace.status_code == 200
        assert len(trace.json()["steps"]) == 5

        # Cross-user isolation
        client.cookies.clear()
        register_user(client, email="bob.m@example.edu", full_name="Bob M")
        assert client.get(f"/api/v1/agents/investigations/{inv_id}/trace").status_code == 404
    finally:
        client.app.dependency_overrides.pop(get_storage, None)  # type: ignore[attr-defined]
