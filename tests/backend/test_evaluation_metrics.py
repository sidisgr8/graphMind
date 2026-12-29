"""Unit tests for Phase 9 evaluation metrics and end-to-end ablation harness."""

from tests.evaluation.benchmark import run_ablation_benchmark
from tests.evaluation.metrics import (
    citation_precision,
    mean_reciprocal_rank,
    ndcg_at_k,
    precision_at_k,
    recall_at_k,
    unsupported_claim_rate,
)


def test_ir_and_grounding_metrics_exact() -> None:
    ranked = ["a", "b", "c", "d"]
    relevant = {"b", "d"}
    assert precision_at_k(ranked, relevant, 2) == 0.5
    assert recall_at_k(ranked, relevant, 2) == 0.5
    assert recall_at_k(ranked, relevant, 4) == 1.0
    assert mean_reciprocal_rank(ranked, relevant) == 0.5
    assert ndcg_at_k(["b", "a"], {"b": 2.0, "a": 1.0}, 2) == 1.0
    assert citation_precision(3, 4) == 0.75
    assert unsupported_claim_rate(["supported", "unsupported", "weakly_supported"]) == 1 / 3


def test_ablation_benchmark_executes_all_four_strategies() -> None:
    report = run_ablation_benchmark()
    assert set(report.keys()) == {"keyword", "vector", "hybrid", "adaptive"}
    for metrics in report.values():
        assert isinstance(metrics, dict)
        assert metrics["queries"] == 3
        assert 0.0 <= float(metrics["mean_mrr"]) <= 1.0
        assert 0.0 <= float(metrics["mean_ndcg_at_3"]) <= 1.0
