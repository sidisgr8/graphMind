"""Citation-backed research paper comparison matrix builder with comparability warnings."""

import json
import re
from typing import Literal

from pydantic import BaseModel, Field

from services.api.models.document import PaperMetadata
from services.api.models.research import ResearchPaper
from services.document_engine.analyzer import (
    _KNOWN_DATASETS_RE,
    _KNOWN_METRICS_RE,
    _SENTENCE_SPLIT_RE,
    StructuredPaperAnalysis,
)
from services.knowledge_engine.extractor import (
    _ABSTRACT_MODELS_RE,
    _FINDING_KW,
    _LIMITATION_KW,
    _norm_model_label,
)

_METHOD_KW = (
    "propos",
    "introduc",
    "framework",
    "method",
    "approach",
    "architect",
    "pipeline",
    "algorithm",
    "plug-and-play",
    "integrat",
    "extractor",
    "filter",
    "hypergraph",
    "query-adaptive",
    "retrieval",
)
_CONTRIBUTION_KW = (
    "we propose",
    "we introduce",
    "we present",
    "our framework",
    "novel",
    "first",
    "plug-and-play",
    "granularity-aware",
    "outperform",
    "preserv",
    "demonstrat",
)
_FUTURE_KW = ("future work", "future research", "remain open", "next step", "promising direction")
_EXTRA_METRIC_RE = re.compile(
    r"\b(fewer tokens|token (?:usage|reduction|cost)|latency|throughput|accuracy|f1|mrr|"
    r"recall@?\d*|precision@?\d*|ndcg@?\d*|em|exact match|rouge-?[12l]?|bleu|bertscore)\b",
    re.IGNORECASE,
)


class ComparisonCell(BaseModel):
    paper_id: str
    value: str
    source_type: Literal["pdf_analysis", "metadata_abstract", "missing"]
    page_refs: list[int] = Field(default_factory=list)


class ComparisonRow(BaseModel):
    dimension: str
    label: str
    cells: list[ComparisonCell]


class ComparabilityWarning(BaseModel):
    code: str
    message: str


class ComparisonMatrix(BaseModel):
    papers: list[dict[str, object]]
    rows: list[ComparisonRow]
    warnings: list[ComparabilityWarning]


def _join_items(items: list[object], max_items: int = 3) -> tuple[str, list[int]]:
    texts: list[str] = []
    pages: list[int] = []
    for item in items[:max_items]:
        stmt = getattr(item, "statement", None)
        if stmt:
            texts.append(stmt)
        page = getattr(item, "page_ref", None)
        if isinstance(page, int) and page not in pages:
            pages.append(page)
    return " ".join(texts) if texts else "Not stated in extracted text.", pages


def _split_sentences(text: str) -> list[str]:
    cleaned = re.sub(r"\s+", " ", text.strip())
    if not cleaned:
        return []
    return [s.strip() for s in _SENTENCE_SPLIT_RE.split(cleaned) if len(s.strip()) >= 18]


def _pick_sentences(sentences: list[str], keywords: tuple[str, ...], limit: int = 2) -> str:
    matched: list[str] = []
    for s in sentences:
        low = s.lower()
        if any(kw in low for kw in keywords):
            matched.append(s)
            if len(matched) >= limit:
                break
    return " ".join(matched)


def _extract_abstract_fields(paper: ResearchPaper) -> dict[str, str]:
    """Deterministically pull structured comparison fields from title, abstract, and topics."""
    abstract = (paper.abstract or "").strip()
    full_text = f"{paper.title}. {abstract}".strip()
    sentences = _split_sentences(abstract)

    # Pick non-overlapping sentences across Objective -> Methodology -> Contributions when possible
    used: set[str] = set()
    obj_sents = sentences[:2]
    objective = " ".join(obj_sents)
    used.update(obj_sents)

    def _pick_distinct(keywords: tuple[str, ...], limit: int = 2) -> str:
        fresh = [s for s in sentences if s not in used and any(k in s.lower() for k in keywords)]
        picked = fresh[:limit] if fresh else []
        if not picked:
            picked = [s for s in sentences if any(k in s.lower() for k in keywords)][:limit]
        used.update(picked)
        return " ".join(picked)

    methodology = _pick_distinct(_METHOD_KW, limit=2)

    # Models / algorithms (normalized & deduplicated)
    seen_models: set[str] = set()
    models: list[str] = []
    for m in _ABSTRACT_MODELS_RE.finditer(full_text):
        label = _norm_model_label(m.group(0))
        key = label.lower()
        if key not in seen_models:
            seen_models.add(key)
            models.append(label)

    # Datasets & metrics
    datasets = sorted({m.group(0) for m in _KNOWN_DATASETS_RE.finditer(full_text)})
    metric_hits: dict[str, str] = {}
    for m in _KNOWN_METRICS_RE.finditer(full_text):
        metric_hits.setdefault(m.group(0).lower(), m.group(0))
    for m in _EXTRA_METRIC_RE.finditer(full_text):
        metric_hits.setdefault(m.group(0).lower(), m.group(0))
    metrics = list(metric_hits.values())

    # Limitations prioritized separately from findings so "failure pattern" doesn't misfile
    limitations = _pick_sentences(sentences, _LIMITATION_KW, limit=2)
    finding_candidates = [
        s
        for s in sentences
        if not any(
            k in s.lower()
            for k in ("limitation", "struggle", "suffer from", "failure pattern")
        )
    ]
    findings = _pick_sentences(finding_candidates, _FINDING_KW, limit=2)
    if not findings:
        findings = _pick_sentences(sentences, _FINDING_KW, limit=2)

    contributions = _pick_distinct(_CONTRIBUTION_KW, limit=2)
    future_work = _pick_sentences(sentences, _FUTURE_KW, limit=2)

    # Include scholarly topics subtly if helpful when abstract has no datasets/metrics
    return {
        "research_objective": objective,
        "methodology": methodology,
        "models": ", ".join(models[:8]),
        "datasets": ", ".join(datasets[:8]),
        "metrics": ", ".join(metrics[:8]),
        "findings": findings,
        "limitations": limitations,
        "contributions": contributions,
        "future_work": future_work,
    }


def _short_paper_name(title: str, max_len: int = 34) -> str:
    """Shorten a paper title cleanly at colon/dash/word boundary for matrix labels."""
    clean = re.sub(r"\s+", " ", title.strip())
    for sep in (":", " — ", " - "):
        if sep in clean:
            head = clean.split(sep, 1)[0].strip()
            if 3 <= len(head) <= max_len:
                return head
    if len(clean) <= max_len:
        return clean
    cut = clean[:max_len].rsplit(" ", 1)[0].strip()
    return cut or clean[:max_len]


def build_comparison_matrix(
    papers: list[ResearchPaper],
    metadata_by_paper: dict[str, PaperMetadata],
) -> ComparisonMatrix:
    analyses: dict[str, StructuredPaperAnalysis | None] = {}
    abstract_fields: dict[str, dict[str, str]] = {}
    paper_headers: list[dict[str, object]] = []
    dataset_sets: dict[str, set[str]] = {}
    metric_sets: dict[str, set[str]] = {}

    for paper in papers:
        meta = metadata_by_paper.get(paper.id)
        parsed: StructuredPaperAnalysis | None = None
        if meta and meta.structured_analysis_json:
            try:
                parsed = StructuredPaperAnalysis.model_validate_json(meta.structured_analysis_json)
            except Exception:
                parsed = None
        analyses[paper.id] = parsed
        if parsed is not None:
            dataset_sets[paper.id] = {d.lower() for d in parsed.datasets}
            metric_sets[paper.id] = {m.lower() for m in parsed.evaluation_metrics}
        else:
            af = _extract_abstract_fields(paper)
            abstract_fields[paper.id] = af
            dataset_sets[paper.id] = {
                x.strip().lower() for x in af["datasets"].split(",") if x.strip()
            }
            metric_sets[paper.id] = {
                x.strip().lower() for x in af["metrics"].split(",") if x.strip()
            }

        paper_headers.append(
            {
                "id": paper.id,
                "title": paper.title,
                "year": paper.publication_year,
                "venue": paper.venue,
                "has_pdf_analysis": parsed is not None,
            }
        )

    dimensions = [
        ("research_objective", "Research objective"),
        ("methodology", "Methodology"),
        ("models", "Methods / concepts / instruments"),
        ("datasets", "Datasets / targets"),
        ("metrics", "Metrics / observables"),
        ("findings", "Key findings"),
        ("limitations", "Limitations"),
        ("contributions", "Contributions"),
        ("future_work", "Future work"),
    ]

    rows: list[ComparisonRow] = []
    for dim_key, label in dimensions:
        cells: list[ComparisonCell] = []
        for paper in papers:
            a = analyses[paper.id]
            if a is None:
                val = (abstract_fields.get(paper.id) or {}).get(dim_key, "").strip()
                if val:
                    cells.append(
                        ComparisonCell(
                            paper_id=paper.id,
                            value=val,
                            source_type="metadata_abstract",
                        )
                    )
                else:
                    cells.append(
                        ComparisonCell(
                            paper_id=paper.id,
                            value=(
                                "Not stated in abstract."
                                if paper.abstract
                                else "No abstract or PDF available yet."
                            ),
                            source_type="missing",
                        )
                    )
                continue

            if dim_key == "research_objective":
                val, pages = _join_items(a.research_objective)
            elif dim_key == "methodology":
                val, pages = _join_items(a.proposed_methodology)
            elif dim_key == "models":
                val = ", ".join(a.models_or_algorithms) or "None detected."
                pages = []
            elif dim_key == "datasets":
                val = ", ".join(a.datasets) or "None detected."
                pages = []
            elif dim_key == "metrics":
                val = ", ".join(a.evaluation_metrics) or "None detected."
                pages = []
            elif dim_key == "findings":
                val, pages = _join_items(a.key_findings)
            elif dim_key == "limitations":
                val, pages = _join_items(a.limitations)
            elif dim_key == "contributions":
                val, pages = _join_items(a.key_contributions)
            else:
                val, pages = _join_items(a.future_work)

            cells.append(
                ComparisonCell(
                    paper_id=paper.id,
                    value=val,
                    source_type="pdf_analysis",
                    page_refs=pages,
                )
            )
        rows.append(ComparisonRow(dimension=dim_key, label=label, cells=cells))

    # Comparability warnings (never imply numeric equivalence across different setups)
    warnings: list[ComparabilityWarning] = []
    missing_pdf = [p.title for p in papers if analyses[p.id] is None]
    if missing_pdf:
        warnings.append(
            ComparabilityWarning(
                code="PARTIAL_METADATA",
                message=(
                    f"{len(missing_pdf)} selected paper(s) do not have processed PDFs yet; "
                    "fields below are extracted directly from their scholarly title and abstract "
                    "(upload PDFs for page-cited full-text analysis)."
                ),
            )
        )

    non_empty_ds = [s for s in dataset_sets.values() if s]
    if len(non_empty_ds) >= 2:
        common = set.intersection(*non_empty_ds)
        union = set.union(*non_empty_ds)
        if union and len(common) < len(union):
            warnings.append(
                ComparabilityWarning(
                    code="DIFFERENT_DATASETS",
                    message=(
                        "Selected papers evaluate on different or only partially overlapping "
                        "datasets. Do not compare reported metrics as directly equivalent."
                    ),
                )
            )

    non_empty_metrics = [s for s in metric_sets.values() if s]
    if len(non_empty_metrics) >= 2:
        common_m = set.intersection(*non_empty_metrics)
        union_m = set.union(*non_empty_metrics)
        if union_m and len(common_m) < len(union_m):
            warnings.append(
                ComparabilityWarning(
                    code="DIFFERENT_METRICS",
                    message=(
                        "Evaluation metrics differ across the selected papers. Align metric "
                        "definitions before drawing quantitative conclusions."
                    ),
                )
            )

    return ComparisonMatrix(papers=paper_headers, rows=rows, warnings=warnings)


def serialize_comparison_warnings(warnings: list[ComparabilityWarning]) -> str:
    return json.dumps([w.model_dump() for w in warnings])
