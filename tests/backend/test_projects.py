"""Tests for research project CRUD and strict cross-user isolation."""

from fastapi.testclient import TestClient

from tests.backend.conftest import register_user


def test_project_crud_lifecycle(client: TestClient) -> None:
    _, headers = register_user(client)

    created = client.post(
        "/api/v1/projects",
        headers=headers,
        json={
            "title": "Adaptive GraphRAG Evaluation",
            "domain": "Natural Language Processing",
            "research_question": "When does GraphRAG outperform hybrid RAG?",
            "description": "Systematic benchmark across multi-hop QA papers.",
        },
    )
    assert created.status_code == 201
    project = created.json()
    pid = project["id"]
    assert project["status"] == "active"
    assert project["paper_count"] == 0

    listed = client.get("/api/v1/projects")
    assert listed.status_code == 200
    assert listed.json()["total"] == 1

    fetched = client.get(f"/api/v1/projects/{pid}")
    assert fetched.status_code == 200
    assert fetched.json()["title"] == "Adaptive GraphRAG Evaluation"

    patched = client.patch(
        f"/api/v1/projects/{pid}",
        headers=headers,
        json={"status": "archived", "title": "Adaptive GraphRAG Benchmark"},
    )
    assert patched.status_code == 200
    assert patched.json()["status"] == "archived"
    assert patched.json()["title"] == "Adaptive GraphRAG Benchmark"

    deleted = client.delete(f"/api/v1/projects/{pid}", headers=headers)
    assert deleted.status_code == 200
    assert client.get(f"/api/v1/projects/{pid}").status_code == 404


def test_cross_user_project_isolation(client: TestClient) -> None:
    _, alice_headers = register_user(client, email="alice@example.edu", full_name="Alice")
    created = client.post(
        "/api/v1/projects",
        headers=alice_headers,
        json={"title": "Alice Private Study"},
    )
    assert created.status_code == 201
    alice_project_id = created.json()["id"]

    # Switch to Bob
    client.cookies.clear()
    _, bob_headers = register_user(client, email="bob@example.edu", full_name="Bob")

    assert client.get(f"/api/v1/projects/{alice_project_id}").status_code == 404
    assert (
        client.patch(
            f"/api/v1/projects/{alice_project_id}",
            headers=bob_headers,
            json={"title": "Tampered"},
        ).status_code
        == 404
    )
    assert (
        client.delete(
            f"/api/v1/projects/{alice_project_id}",
            headers=bob_headers,
        ).status_code
        == 404
    )
    assert client.get("/api/v1/projects").json()["total"] == 0
