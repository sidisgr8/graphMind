"""Tests for Phase 8: reviews, gaps, hypotheses, experiments, and PDF/MD/CSV/JSON exports."""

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


def test_reviews_gaps_hypotheses_experiments_and_exports(
    client: TestClient, tmp_path: Path
) -> None:
    storage = LocalPrivateStorage(str(tmp_path / "storage"))
    client.app.dependency_overrides[get_storage] = lambda: storage  # type: ignore[attr-defined]
    try:
        _, alice_headers = register_user(
            client, email="alice.p8@example.edu", full_name="Alice P8"
        )
        p1 = _pdf(
            "Adaptive RAG Eval",
            "Abstract\nWe evaluate BERT on HotpotQA using F1.\n\n"
            "Limitations\nA key limitation is high retrieval latency and computational cost.",
        )
        client.post(
            "/api/v1/library/upload",
            headers=alice_headers,
            files={"files": ("r1.pdf", p1, "application/pdf")},
        )

        # Literature review generation + section edit
        rev = client.post(
            "/api/v1/reviews",
            headers=alice_headers,
            json={"topic": "Adaptive RAG latency", "depth": "standard"},
        )
        assert rev.status_code == 201
        rev_id = rev.json()["id"]
        assert "not a formally systematic" in rev.json()["disclaimer"].lower()
        assert len(rev.json()["sections"]) == 6

        # Gap analysis + Hypothesis generation + Experiment Plan conversion
        gaps = client.post("/api/v1/research-gaps/analyze", headers=alice_headers, json={})
        assert gaps.status_code == 201
        assert len(gaps.json()) >= 1
        gap_id = gaps.json()[0]["id"]

        hyps = client.post(
            "/api/v1/hypotheses/generate",
            headers=alice_headers,
            json={"gap_id": gap_id},
        )
        assert hyps.status_code == 201
        assert len(hyps.json()) >= 1
        hyp_id = hyps.json()[0]["id"]

        exp = client.post(
            "/api/v1/experiments",
            headers=alice_headers,
            json={"hypothesis_id": hyp_id},
        )
        assert exp.status_code == 201
        assert "class StudyConfig" in exp.json()["code_template_py"]
        exp_id = exp.json()["id"]

        logged = client.post(
            f"/api/v1/experiments/{exp_id}/results",
            headers=alice_headers,
            json={"config": {"top_k": 5}, "metrics_result": {"f1": 0.74}},
        )
        assert logged.status_code == 200
        assert logged.json()["execution_mode"] == "manual_entry"

        # Report creation + ALL 4 export formats (PDF, Markdown, CSV, JSON)
        rep = client.post(
            "/api/v1/reports",
            headers=alice_headers,
            json={"report_type": "literature_review", "source_id": rev_id},
        )
        assert rep.status_code == 201
        rep_id = rep.json()["id"]

        pdf_res = client.get(f"/api/v1/reports/{rep_id}/export?format=pdf")
        assert pdf_res.status_code == 200
        assert pdf_res.content.startswith(b"%PDF-")

        md_res = client.get(f"/api/v1/reports/{rep_id}/export?format=markdown")
        assert md_res.status_code == 200
        assert b"#" in md_res.content

        csv_res = client.get(f"/api/v1/reports/{rep_id}/export?format=csv")
        assert csv_res.status_code == 200
        assert b"Section Key,Title,Content" in csv_res.content

        json_res = client.get(f"/api/v1/reports/{rep_id}/export?format=json")
        assert json_res.status_code == 200
        assert json_res.json()["data"]["topic"] == "Adaptive RAG latency"

        # Dashboard real counts updated
        summary = client.get("/api/v1/dashboard/summary").json()
        assert summary["counts"]["literature_reviews"] == 1
        assert summary["counts"]["reports"] == 1

        # Cross-user isolation
        client.cookies.clear()
        register_user(client, email="bob.p8@example.edu", full_name="Bob P8")
        assert client.get(f"/api/v1/reports/{rep_id}/export?format=pdf").status_code == 404
        assert client.get("/api/v1/reviews").json() == []
    finally:
        client.app.dependency_overrides.pop(get_storage, None)  # type: ignore[attr-defined]
