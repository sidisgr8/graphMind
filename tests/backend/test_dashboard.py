"""Tests confirming dashboard summary reflects real database state only."""

from fastapi.testclient import TestClient

from tests.backend.conftest import register_user


def test_dashboard_summary_uses_real_counts(client: TestClient) -> None:
    _, headers = register_user(client)

    empty = client.get("/api/v1/dashboard/summary")
    assert empty.status_code == 200
    assert empty.json()["counts"] == {
        "projects": 0,
        "papers_collected": 0,
        "investigations": 0,
        "literature_reviews": 0,
        "reports": 0,
    }
    assert empty.json()["recent_projects"] == []

    for title in ("RAG Hallucination Study", "Graph Retrieval Survey"):
        res = client.post("/api/v1/projects", headers=headers, json={"title": title})
        assert res.status_code == 201

    populated = client.get("/api/v1/dashboard/summary")
    assert populated.status_code == 200
    assert populated.json()["counts"]["projects"] == 2
    assert len(populated.json()["recent_projects"]) == 2
