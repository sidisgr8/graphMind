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


def test_graph_crud_positions_and_rebuild_preservation(client: TestClient) -> None:
    _, alice_headers = register_user(client, email="edit.g@example.edu", full_name="Edit Graph")
    proj = client.post(
        "/api/v1/projects", headers=alice_headers, json={"title": "Exoplanet Graph"}
    ).json()
    imp = client.post(
        "/api/v1/discovery/import",
        headers=alice_headers,
        json={
            "project_id": proj["id"],
            "papers": [
                {
                    "temp_id": "oa:W900",
                    "title": "Atmospheric Biosignatures on TRAPPIST-1e",
                    "abstract": "We analyze O2 and CH4 disequilibrium with JWST.",
                    "authors": [{"name": "Jane Astro"}],
                    "publication_year": 2025,
                    "is_open_access": True,
                    "sources": ["openalex"],
                }
            ],
        },
    )
    assert imp.status_code == 201
    paper_id = imp.json()["items"][0]["paper_id"]

    # Create standalone custom node inside project (must appear even with 0 edges)
    c_res = client.post(
        "/api/v1/graph/nodes",
        headers=alice_headers,
        json={
            "label": "Abiotic CO2 photolysis",
            "node_type": "Limitation",
            "year": 2024,
            "note": "Major false positive channel on M-dwarf planets",
            "project_id": proj["id"],
            "x": 120.5,
            "y": 340.0,
        },
    )
    assert c_res.status_code == 200
    custom = c_res.json()
    assert custom["properties"]["manual"] is True
    assert custom["properties"]["x"] == 120.5

    g = client.get(f"/api/v1/graph?project_id={proj['id']}")
    assert g.status_code == 200
    node_ids = {n["id"] for n in g.json()["nodes"]}
    assert custom["id"] in node_ids

    # Build graph from imported paper -> must keep the standalone custom node & its coords!
    assert client.post("/api/v1/graph/rebuild", headers=alice_headers).status_code == 200
    g = client.get(f"/api/v1/graph?project_id={proj['id']}")
    assert g.status_code == 200
    paper_node = next(n for n in g.json()["nodes"] if n["node_type"] == "Paper")

    # Save moved position in batch
    pos_res = client.post(
        "/api/v1/graph/nodes/positions",
        headers=alice_headers,
        json={"positions": [{"id": paper_node["id"], "x": 512.0, "y": 88.2}]},
    )
    assert pos_res.status_code == 200
    assert pos_res.json()["updated"] == 1

    # Update custom node label + note
    u_res = client.patch(
        f"/api/v1/graph/nodes/{custom['id']}",
        headers=alice_headers,
        json={"label": "CO2 photolysis false positive", "note": "Updated note"},
    )
    assert u_res.status_code == 200
    assert u_res.json()["label"] == "CO2 photolysis false positive"
    assert u_res.json()["properties"]["note"] == "Updated note"

    # Connect custom node to paper node
    e_res = client.post(
        "/api/v1/graph/edges",
        headers=alice_headers,
        json={
            "source_node_id": paper_node["id"],
            "target_node_id": custom["id"],
            "relation_type": "contradicts",
            "source_paper_id": paper_id,
            "page_ref": 4,
            "evidence_snippet": "CO2 photolysis mimics biogenic O2.",
            "confidence": 0.9,
        },
    )
    assert e_res.status_code == 200
    edge = e_res.json()
    assert edge["relation_type"] == "CONTRADICTS"
    assert edge["extraction_method"] == "manual"

    # Rebuild MUST preserve manual node, manual edge, note, and saved coordinates
    reb = client.post("/api/v1/graph/rebuild", headers=alice_headers)
    assert reb.status_code == 200

    g2 = client.get(f"/api/v1/graph?project_id={proj['id']}").json()
    rebuilt_paper = next(n for n in g2["nodes"] if n["node_type"] == "Paper")
    rebuilt_custom = next(n for n in g2["nodes"] if n["label"] == "CO2 photolysis false positive")
    assert rebuilt_paper["properties"]["x"] == 512.0
    assert rebuilt_custom["properties"]["note"] == "Updated note"
    assert rebuilt_custom["properties"]["manual"] is True
    rebuilt_edge = next(e for e in g2["edges"] if e["extraction_method"] == "manual")
    assert rebuilt_edge["relation_type"] == "CONTRADICTS"

    # Edit edge
    ue = client.patch(
        f"/api/v1/graph/edges/{rebuilt_edge['id']}",
        headers=alice_headers,
        json={"relation_type": "IDENTIFIES_LIMITATION", "confidence": 0.75},
    )
    assert ue.status_code == 200
    assert ue.json()["relation_type"] == "IDENTIFIES_LIMITATION"
    assert ue.json()["confidence"] == 0.75

    # Reset layout clears x/y without deleting custom nodes
    rst = client.post(
        "/api/v1/graph/positions/reset",
        headers=alice_headers,
        json={"project_id": proj["id"]},
    )
    assert rst.status_code == 200
    assert rst.json()["updated"] >= 1
    g3 = client.get(f"/api/v1/graph?project_id={proj['id']}").json()
    assert all("x" not in n["properties"] for n in g3["nodes"])

    # Cross-user isolation: Bob cannot edit or delete Alice's node/edge
    client.cookies.clear()
    _, bob_headers = register_user(client, email="bob.edit@example.edu", full_name="Bob Edit")
    assert (
        client.patch(
            f"/api/v1/graph/nodes/{rebuilt_custom['id']}",
            headers=bob_headers,
            json={"label": "Hacked"},
        ).status_code
        == 404
    )
    assert (
        client.delete(
            f"/api/v1/graph/edges/{rebuilt_edge['id']}",
            headers=bob_headers,
        ).status_code
        == 404
    )

    # Alice deletes her custom node (cascading its edge)
    client.cookies.clear()
    login = client.post(
        "/api/v1/auth/login",
        json={"email": "edit.g@example.edu", "password": "StrongPass!23"},
    )
    assert login.status_code == 200
    csrf = {"X-CSRF-Token": login.json()["csrf_token"]}
    d_res = client.delete(f"/api/v1/graph/nodes/{rebuilt_custom['id']}", headers=csrf)
    assert d_res.status_code == 200
    g4 = client.get(f"/api/v1/graph?project_id={proj['id']}").json()
    assert all(n["id"] != rebuilt_custom["id"] for n in g4["nodes"])
    assert all(e["id"] != rebuilt_edge["id"] for e in g4["edges"])
