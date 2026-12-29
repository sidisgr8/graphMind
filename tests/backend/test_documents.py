"""End-to-end tests for Phase 3 Document Intelligence using real generated PyMuPDF PDFs."""

from pathlib import Path

import fitz  # PyMuPDF
from fastapi.testclient import TestClient

from services.api.routes.documents import get_storage
from services.document_engine.storage import LocalPrivateStorage
from tests.backend.conftest import register_user


def _build_real_pdf_bytes() -> bytes:
    """Create a multi-page academic PDF with sections, datasets, metrics, and references."""
    doc = fitz.open()
    doc.set_metadata(
        {
            "title": "Adaptive GraphRAG for Reducing Hallucinations",
            "author": "Ada Lovelace, Alan Turing",
        }
    )

    page1 = doc.new_page()
    page1.insert_text(
        (50, 60),
        "Adaptive GraphRAG for Reducing Hallucinations\n\n"
        "Abstract\n"
        "We propose an adaptive GraphRAG framework that reduces hallucinations in multi-hop "
        "question answering on HotpotQA and Natural Questions. Our experiments demonstrate "
        "strong gains in F1 and Exact Match over baseline BM25 retrieval.\n\n"
        "1. Introduction\n"
        "Large language models struggle with factual hallucinations on knowledge-intensive tasks. "
        "The core problem is retrieving multi-hop evidence efficiently under bounded latency.\n\n"
        "2. Methodology\n"
        "Our architecture combines BM25 lexical search, dense RAG embeddings, and Neo4j graph "
        "traversal controlled by a complexity router.",
        fontsize=11,
    )

    page2 = doc.new_page()
    page2.insert_text(
        (50, 60),
        "3. Evaluation\n"
        "We evaluate BERT, RoBERTa, and LLaMA on HotpotQA, MuSiQue, and SciFact datasets "
        "using F1, MRR, and nDCG@10 metrics. Results improve Exact Match and Latency.\n\n"
        "4. Limitations\n"
        "A key limitation is sensitivity to entity extraction errors and higher graph "
        "construction cost on long documents.\n\n"
        "5. Future Work\n"
        "Future work should extend this pipeline to cross-lingual corpora and verification.\n\n"
        "References\n"
        "[1] Lewis, P. et al. Retrieval-Augmented Generation for NLP Tasks. 2020.\n"
        "[2] Edge, D. et al. From Local to Global: A Graph RAG Approach. 2024.",
        fontsize=11,
    )

    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes


def test_pdf_upload_extraction_analysis_search_notes_tags_and_isolation(
    client: TestClient, tmp_path: Path
) -> None:
    storage = LocalPrivateStorage(str(tmp_path / "storage"))
    client.app.dependency_overrides[get_storage] = lambda: storage  # type: ignore[attr-defined]
    try:
        _, alice_headers = register_user(client, email="alice.pdf@example.edu", full_name="Alice P")
        pdf_bytes = _build_real_pdf_bytes()

        # Reject fake non-PDF upload
        bad = client.post(
            "/api/v1/library/upload",
            headers=alice_headers,
            files={"files": ("notes.txt", b"hello world", "text/plain")},
        )
        assert bad.status_code == 400

        # Reject renamed file with invalid PDF magic bytes
        spoofed = client.post(
            "/api/v1/library/upload",
            headers=alice_headers,
            files={"files": ("fake.pdf", b"not actually a pdf", "application/pdf")},
        )
        assert spoofed.status_code == 400
        assert spoofed.json()["error"]["code"] == "INVALID_PDF_HEADER"

        # Upload real PDF
        up = client.post(
            "/api/v1/library/upload",
            headers=alice_headers,
            files={"files": ("adaptive_graphrag.pdf", pdf_bytes, "application/pdf")},
        )
        assert up.status_code == 201, up.text
        body = up.json()
        assert body["uploaded_count"] == 1
        assert body["duplicate_count"] == 0
        paper_id = body["items"][0]["paper_id"]
        entry_id = body["items"][0]["library_entry_id"]
        job_id = body["items"][0]["job_id"]

        # Duplicate SHA-256 upload is detected and skipped cleanly
        dup = client.post(
            "/api/v1/library/upload",
            headers=alice_headers,
            files={"files": ("adaptive_graphrag_copy.pdf", pdf_bytes, "application/pdf")},
        )
        assert dup.status_code == 201
        assert dup.json()["duplicate_count"] == 1

        # Verify job & file completed
        job = client.get(f"/api/v1/jobs/{job_id}")
        assert job.status_code == 200
        assert job.json()["status"] == "completed"
        assert job.json()["progress"] == 100

        files_res = client.get(f"/api/v1/library/{paper_id}/files")
        assert files_res.status_code == 200
        assert files_res.json()[0]["processing_status"] == "completed"
        assert files_res.json()[0]["page_count"] == 2

        # Verify extracted PDF download returns real PDF bytes
        dl = client.get(f"/api/v1/library/{paper_id}/file")
        assert dl.status_code == 200
        assert dl.content.startswith(b"%PDF-")

        # Verify structured 10-field extractive analysis
        analysis_res = client.get(f"/api/v1/library/{paper_id}/analysis")
        assert analysis_res.status_code == 200
        a = analysis_res.json()["analysis"]
        assert a["analysis_mode"] == "extractive_no_llm"
        assert "HotpotQA" in a["datasets"]
        assert "BERT" in a["models_or_algorithms"]
        assert any(m.lower() == "f1" for m in a["evaluation_metrics"])
        assert len(a["limitations"]) >= 1
        assert analysis_res.json()["references_count"] == 2

        # Verify extracted chunks preserve section & page provenance
        chunks = client.get(f"/api/v1/library/{paper_id}/chunks").json()
        assert len(chunks) >= 3
        assert all(c["page_start"] >= 1 for c in chunks)

        # Verify hybrid BM25 + vector chunk search finds relevant passage
        hits = client.post(
            "/api/v1/library/search",
            headers=alice_headers,
            json={"query": "entity extraction errors graph construction cost", "mode": "hybrid"},
        )
        assert hits.status_code == 200
        assert len(hits.json()) >= 1
        assert "limitation" in hits.json()[0]["content"].lower()

        # Verify notes & tags CRUD
        note = client.post(
            f"/api/v1/library/{paper_id}/notes",
            headers=alice_headers,
            json={"title": "Key caveat", "content_md": "Watch entity noise.", "page_ref": 2},
        )
        assert note.status_code == 201
        note_id = note.json()["id"]
        assert len(client.get(f"/api/v1/library/{paper_id}/notes").json()) == 1
        del_res = client.delete(f"/api/v1/library/notes/{note_id}", headers=alice_headers)
        assert del_res.status_code == 200

        tag = client.post("/api/v1/tags", headers=alice_headers, json={"name": "GraphRAG"})
        assert tag.status_code == 201
        tag_id = tag.json()["id"]
        assert (
            client.post(
                f"/api/v1/library/entries/{entry_id}/tags/{tag_id}", headers=alice_headers
            ).status_code
            == 200
        )

        # Verify retry endpoint re-runs processing cleanly
        retried = client.post(f"/api/v1/library/{paper_id}/retry", headers=alice_headers)
        assert retried.status_code == 200
        assert retried.json()["status"] == "completed"

        # Verify strict cross-user isolation for private PDF, analysis, chunks, and search
        client.cookies.clear()
        _, bob_headers = register_user(client, email="bob.pdf@example.edu", full_name="Bob P")
        assert client.get(f"/api/v1/library/{paper_id}/file").status_code == 404
        assert client.get(f"/api/v1/library/{paper_id}/analysis").status_code == 404
        assert client.get(f"/api/v1/library/{paper_id}/chunks").json() == []
        bob_hits = client.post(
            "/api/v1/library/search",
            headers=bob_headers,
            json={"query": "HotpotQA GraphRAG hallucinations"},
        )
        assert bob_hits.json() == []
    finally:
        client.app.dependency_overrides.pop(get_storage, None)  # type: ignore[attr-defined]
