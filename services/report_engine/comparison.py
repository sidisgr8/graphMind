"""Citation-backed research paper comparison matrix builder with comparability warnings."""

import json
from typing import Literal

from pydantic import BaseModel, Field

from services.api.models.document import PaperMetadata
from services.api.models.research import ResearchPaper
from services.document_engine.analyzer import StructuredPaperAnalysis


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


def build_comparison_matrix(
    papers: list[ResearchPaper],
    metadata_by_paper: dict[str, PaperMetadata],
) -> ComparisonMatrix:
    analyses: dict[str, StructuredPaperAnalysis | None] = {}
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
        dataset_sets[paper.id] = {d.lower() for d in (parsed.datasets if parsed else [])}
        metric_sets[paper.id] = {m.lower() for m in (parsed.evaluation_metrics if parsed else [])}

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
        ("models", "Models / algorithms"),
        ("datasets", "Datasets"),
        ("metrics", "Evaluation metrics"),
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
                if dim_key == "research_objective" and paper.abstract:
                    cells.append(
                        ComparisonCell(
                            paper_id=paper.id,
                            value=paper.abstract[:380],
                            source_type="metadata_abstract",
                        )
                    )
                else:
                    cells.append(
                        ComparisonCell(
                            paper_id=paper.id,
                            value="Upload and process PDF to extract this field.",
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
                    f"{len(missing_pdf)} selected paper(s) do not have processed PDF analysis yet; "
                    "only abstract/metadata fields are shown where available."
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
