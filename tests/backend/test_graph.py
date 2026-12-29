"""Tests for Phase 5 Knowledge Graph construction, entity resolution, provenance, and isolation."""

from pathlib import Path

import fitz
from fastapi.testclient import TestClient

from services.api.core.database import SessionLocal  # noqa: F401
from services.api.routes.documents import get_storage
from services.document_engine.storage import LocalPrivateStorage
from services.knowledge_engine.queries import find_multi_hop_context
from tests.backend.conftest import register_user


def _pdf(title: str, body: str) -> bytes:
    doc = fitz.open()
    doc.set_metadata({"title": title, "author": "Ada Lovelace"})
    page = doc.new_page()
    page.insert_text((50, 60), f"{title}\n\n{body}", fontsize=11)
    raw = doc.tobytes()
    doc.close()
    return raw


def test_graph_extraction_shared_entity_provenance_and_isolation(
    client: TestClient, db_session, tmp_path: Path  # type: ignore[no-untyped-def]
) -> None:
    storage = LocalPrivateStorage(str(tmp_path / "storage"))
    client.app.dependency_overrides[get_storage] = lambda: storage  # type: ignore[attr-defined]
    try:
        alice_data, alice_headers = register_user(
            client, email="alice.g@example.edu", full_name="Alice G"
        )
        alice_id = alice_data["user"]["id"]

        p1 = _pdf(
            "Paper A Adaptive RAG",
            "Abstract\nWe evaluate BERT and RAG on HotpotQA using F1 metric.\n\n"
            "Limitations\nA key limitation is sensitivity to chunk overlap.",
        )
        p2 = _pdf(
            "Paper B Graph RAG",
            "Abstract\nWe evaluate GraphRAG and BERT on HotpotQA using Exact Match.\n\n"
            "Findings\nResults improve multi-hop reasoning accuracy.",
        )

        client.post(
            "/api/v1/library/upload",
            headers=alice_headers,
            files={"files": ("a.pdf", p1, "application/pdf")},
        )
        client.post(
            "/api/v1/library/upload",
            headers=alice_headers,
            files={"files": ("b.pdf", p2, "application/pdf")},
        )

        # Fetch Alice's knowledge graph (auto-built during pipeline graph_construction stage)
        g = client.get("/api/v1/graph")
        assert g.status_code == 200
        nodes = g.json()["nodes"]
        edges = g.json()["edges"]
        assert len(nodes) >= 6
        assert len(edges) >= 6

        # Entity resolution: BOTH papers share a single canonical HotpotQA Dataset node
        hotpot_nodes = [
            n for n in nodes if n["node_type"] == "Dataset" and n["label"] == "HotpotQA"
        ]
        assert len(hotpot_nodes) == 1
        hotpot_id = hotpot_nodes[0]["id"]

        hotpot_edges = [
            e
            for e in edges
            if e["target_node_id"] == hotpot_id and e["relation_type"] == "EVALUATED_ON"
        ]
        assert len(hotpot_edges) == 2

        # Inspect provenance on an edge
        prov = client.get(f"/api/v1/graph/edges/{hotpot_edges[0]['id']}")
        assert prov.status_code == 200
        assert prov.json()["extraction_method"] == "analysis_structured"
        assert "HotpotQA" in (prov.json()["evidence_snippet"] or "")

        # Concept search + progressive neighbour expansion
        found = client.get("/api/v1/graph/search?q=HotpotQA")
        assert found.status_code == 200
        assert len(found.json()) == 1

        nb = client.get(f"/api/v1/graph/neighbours?node_id={hotpot_id}&depth=1")
        assert nb.status_code == 200
        assert len(nb.json()["nodes"]) == 3  # HotpotQA + Paper A + Paper B

        # Multi-hop BFS helper returns cross-paper relational evidence for GraphRAG
        paths, related_papers = find_multi_hop_context(
            db_session, owner_id=alice_id, query="Which papers evaluate BERT on HotpotQA?"
        )
        assert len(paths) >= 2
        assert len(related_papers) == 2

        # Strict cross-user isolation
        client.cookies.clear()
        register_user(client, email="bob.g@example.edu", full_name="Bob G")
        assert client.get("/api/v1/graph").json()["nodes"] == []
        assert client.get(f"/api/v1/graph/edges/{hotpot_edges[0]['id']}").status_code == 404
    finally:
        client.app.dependency_overrides.pop(get_storage, None)  # type: ignore[attr-defined]


def test_graph_extracts_concepts_from_imported_abstract_without_pdf(client: TestClient) -> None:
    _, headers = register_user(client, email="abs.g@example.edu", full_name="Abs Graph")
    proj = client.post(
        "/api/v1/projects", headers=headers, json={"title": "Abstract Graph Study"}
    ).json()
    imp = client.post(
        "/api/v1/discovery/import",
        headers=headers,
        json={
            "project_id": proj["id"],
            "papers": [
                {
                    "temp_id": "oa:W801",
                    "title": "Hyper-RAG: Combating LLM Hallucinations",
                    "abstract": (
                        "Hyper-RAG combines GraphRAG and LLM retrieval on HotpotQA and improves "
                        "accuracy over baselines. However, graph construction incurs high latency "
                        "on large corpora."
                    ),
                    "authors": [{"name": "Ada Test"}],
                    "publication_year": 2026,
                    "is_open_access": True,
                    "sources": ["openalex"],
                }
            ],
        },
    )
    assert imp.status_code == 201

    reb = client.post("/api/v1/graph/rebuild", headers=headers)
    assert reb.status_code == 200

    g = client.get("/api/v1/graph")
    assert g.status_code == 200
    types = {n["node_type"] for n in g.json()["nodes"]}
    assert "Model" in types
    assert "Dataset" in types
    assert "Finding" in types
    assert "Limitation" in types
    methods = {e["extraction_method"] for e in g.json()["edges"]}
    assert "abstract_extractive" in methods
