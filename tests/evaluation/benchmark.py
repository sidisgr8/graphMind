"""Runnable Phase 9 ablation benchmark comparing BM25, Vector, Hybrid, and Adaptive GraphRAG.

Uses a deterministic local corpus built from real PyMuPDF documents in an isolated temp DB.
Reports strictly measured values — never fabricated or projected scores.
"""

import json
import tempfile
import time
from pathlib import Path

import fitz
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from services.api.models import Base
from services.api.models.document import PaperFile
from services.api.models.research import ProjectPaper, ResearchPaper
from services.api.models.user import User
from services.document_engine.pipeline import process_paper_file
from services.document_engine.storage import LocalPrivateStorage
from services.retrieval_engine.adaptive_rag import run_adaptive_retrieval
from tests.evaluation.metrics import (
    QueryEvalResult,
    mean_reciprocal_rank,
    ndcg_at_k,
    recall_at_k,
)

CORPUS_DOCS = [
    (
        "doc_rag",
        "Retrieval-Augmented Generation Baseline",
        "Abstract\nRetrieval-augmented generation reduces factual hallucinations using dense "
        "non-parametric memory on Natural Questions and TriviaQA.\n\n"
        "Limitations\nHigh memory footprint and sensitivity to stale passage indexes.",
    ),
    (
        "doc_graphrag",
        "Adaptive GraphRAG for Multi-Hop QA",
        "Abstract\nWe propose Adaptive GraphRAG combining BM25, dense vectors, and Neo4j "
        "entity traversal on HotpotQA and MuSiQue using F1 and Exact Match.\n\n"
        "Limitations\nEntity extraction errors can degrade multi-hop graph path precision.",
    ),
    (
        "doc_rerank",
        "Cross-Encoder Reranking for Citation Accuracy",
        "Abstract\nCross-encoder reranking improves citation precision and MRR on SciFact "
        "and BEIR benchmarks under strict latency budgets.\n\n"
        "Limitations\nAdditional GPU inference latency grows linearly with candidate count.",
    ),
]

EVAL_CASES = [
    {
        "query": "How does stale passage index sensitivity affect retrieval memory?",
        "relevant": {"doc_rag"},
        "gains": {"doc_rag": 2.0},
    },
    {
        "query": "Compare limitations of entity extraction errors on HotpotQA across papers.",
        "relevant": {"doc_graphrag"},
        "gains": {"doc_graphrag": 2.0},
    },
    {
        "query": "Which metric improves on SciFact and BEIR with reranking latency budgets?",
        "relevant": {"doc_rerank"},
        "gains": {"doc_rerank": 2.0},
    },
]


def _make_pdf(title: str, body: str) -> bytes:
    doc = fitz.open()
    doc.set_metadata({"title": title, "author": "Benchmark Author"})
    page = doc.new_page()
    page.insert_text((50, 60), f"{title}\n\n{body}", fontsize=11)
    raw = doc.tobytes()
    doc.close()
    return raw


def run_ablation_benchmark() -> dict[str, object]:
    strategies = ["keyword", "vector", "hybrid", "adaptive"]
    summary: dict[str, object] = {}

    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        engine = create_engine(f"sqlite:///{tmp_path / 'bench.db'}", future=True)
        Base.metadata.create_all(bind=engine)
        session_local = sessionmaker(bind=engine, future=True)
        storage = LocalPrivateStorage(str(tmp_path / "storage"))

        db = session_local()
        try:
            user = User(email="bench@graphmind.local", full_name="Bench User")
            db.add(user)
            db.flush()

            doc_key_by_paper_id: dict[str, str] = {}
            for doc_key, title, body in CORPUS_DOCS:
                paper = ResearchPaper(
                    title=title,
                    normalized_title=title.lower(),
                    is_private_upload=True,
                    owner_id=user.id,
                )
                db.add(paper)
                db.flush()
                db.add(
                    ProjectPaper(
                        owner_id=user.id, paper_id=paper.id, import_source="benchmark"
                    )
                )
                pf = PaperFile(
                    owner_id=user.id,
                    paper_id=paper.id,
                    storage_backend="local",
                    blob_path=f"{doc_key}.pdf",
                    original_filename=f"{doc_key}.pdf",
                    file_size_bytes=1,
                    sha256_hash=doc_key.ljust(64, "0"),
                )
                storage.put_bytes(pf.blob_path, _make_pdf(title, body))
                db.add(pf)
                db.commit()
                process_paper_file(db=db, file_id=pf.id, storage=storage)
                doc_key_by_paper_id[paper.id] = doc_key

            for mode in strategies:
                results: list[QueryEvalResult] = []
                for case in EVAL_CASES:
                    t0 = time.perf_counter()
                    res = run_adaptive_retrieval(
                        db=db,
                        owner_id=user.id,
                        question=str(case["query"]),
                        requested_mode=mode,
                        top_k=3,
                    )
                    ms = (time.perf_counter() - t0) * 1000.0
                    ranked_docs: list[str] = []
                    for h in res.hits:
                        dk = doc_key_by_paper_id.get(h.paper_id, h.paper_id)
                        if dk not in ranked_docs:
                            ranked_docs.append(dk)

                    results.append(
                        QueryEvalResult(
                            strategy=mode,
                            query=str(case["query"]),
                            recall_at_3=recall_at_k(ranked_docs, case["relevant"], 3),  # type: ignore[arg-type]
                            mrr=mean_reciprocal_rank(ranked_docs, case["relevant"]),  # type: ignore[arg-type]
                            ndcg_at_3=ndcg_at_k(ranked_docs, case["gains"], 3),  # type: ignore[arg-type]
                            latency_ms=round(ms, 2),
                            selected_strategy=res.final_strategy,
                            graph_paths_count=len(res.graph_paths),
                        )
                    )

                n = max(len(results), 1)
                summary[mode] = {
                    "queries": len(results),
                    "mean_recall_at_3": round(sum(r.recall_at_3 for r in results) / n, 4),
                    "mean_mrr": round(sum(r.mrr for r in results) / n, 4),
                    "mean_ndcg_at_3": round(sum(r.ndcg_at_3 for r in results) / n, 4),
                    "mean_latency_ms": round(sum(r.latency_ms for r in results) / n, 2),
                    "selected_strategies": [r.selected_strategy for r in results],
                    "total_graph_paths": sum(r.graph_paths_count for r in results),
                }
        finally:
            db.close()
            engine.dispose()

    return summary


if __name__ == "__main__":
    print(json.dumps(run_ablation_benchmark(), indent=2))
