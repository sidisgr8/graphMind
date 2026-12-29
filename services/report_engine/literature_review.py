"""Structured literature review generator grounded in real library metadata & PDF analyses."""

from collections import Counter

from services.api.models.document import PaperMetadata
from services.api.models.research import ResearchPaper
from services.document_engine.analyzer import StructuredPaperAnalysis

REVIEW_DISCLAIMER = (
    "Automated synthesis generated from papers currently stored in your GraphMind workspace. "
    "This is NOT a formally systematic or PRISMA-compliant review. Verify direct claims against "
    "the cited primary sources."
)


def _format_ref(idx: int, paper: ResearchPaper) -> str:
    ordered = sorted(paper.authors, key=lambda x: x.author_order)[:5]
    authors = ", ".join(a.author_name for a in ordered)
    if len(paper.authors) > 5:
        authors += " et al."
    year = paper.publication_year or "n.d."
    venue = f" {paper.venue}." if paper.venue else ""
    doi = f" doi:{paper.canonical_doi}" if paper.canonical_doi else ""
    return f"[{idx}] {authors or 'Unknown Author'} ({year}). {paper.title}.{venue}{doi}"


def build_literature_review(
    topic: str,
    papers: list[ResearchPaper],
    meta_by_paper: dict[str, PaperMetadata],
    depth: str = "standard",
) -> tuple[list[dict[str, str]], list[str]]:
    """Generate editable citation-backed literature review sections and bibliography."""
    refs = [_format_ref(i, p) for i, p in enumerate(papers, start=1)]
    ref_num = {p.id: i for i, p in enumerate(papers, start=1)}

    analyses: dict[str, StructuredPaperAnalysis] = {}
    for p in papers:
        meta = meta_by_paper.get(p.id)
        if meta and meta.structured_analysis_json:
            try:
                analyses[p.id] = StructuredPaperAnalysis.model_validate_json(
                    meta.structured_analysis_json
                )
            except Exception:
                continue

    years = sorted(p.publication_year for p in papers if p.publication_year)
    year_span = f"{years[0]}–{years[-1]}" if years else "undated"

    model_counts: Counter[str] = Counter()
    dataset_counts: Counter[str] = Counter()
    metric_counts: Counter[str] = Counter()
    for a in analyses.values():
        model_counts.update(a.models_or_algorithms)
        dataset_counts.update(a.datasets)
        metric_counts.update(a.evaluation_metrics)

    # 1. Introduction
    intro = (
        f"This literature review synthesizes {len(papers)} paper(s) ({year_span}) collected "
        f"for the topic \"{topic}\". "
        f"{len(analyses)} paper(s) include full extracted PDF analysis; the remainder contribute "
        "scholarly metadata and abstracts."
    )

    # 2. Existing approaches & methodology comparison
    approach_lines: list[str] = []
    for p in papers:
        idx = ref_num[p.id]
        a = analyses.get(p.id)
        if a and a.proposed_methodology:
            quote = a.proposed_methodology[0].statement
            approach_lines.append(f"- **[{idx}] {p.title}**: \"{quote}\"")
        elif p.abstract:
            approach_lines.append(f"- **[{idx}] {p.title}** (abstract): {p.abstract[:240]}")
        else:
            approach_lines.append(f"- **[{idx}] {p.title}** (metadata only).")
    approaches = "\n".join(approach_lines) or "No papers included in scope."

    # 3. Datasets & evaluation metrics
    ds_text = (
        ", ".join(f"{name} ({cnt})" for name, cnt in dataset_counts.most_common(10))
        if dataset_counts
        else "No datasets extracted from current PDFs."
    )
    metric_text = (
        ", ".join(f"{name} ({cnt})" for name, cnt in metric_counts.most_common(10))
        if metric_counts
        else "No evaluation metrics extracted from current PDFs."
    )
    model_text = (
        ", ".join(f"{name} ({cnt})" for name, cnt in model_counts.most_common(10))
        if model_counts
        else "No models/algorithms extracted from current PDFs."
    )
    datasets_sec = (
        f"**Models / Algorithms:** {model_text}\n\n"
        f"**Datasets observed:** {ds_text}\n\n"
        f"**Evaluation metrics:** {metric_text}"
    )

    # 4. Key findings
    finding_lines: list[str] = []
    for p in papers:
        a = analyses.get(p.id)
        if a and a.key_findings:
            idx = ref_num[p.id]
            for f in a.key_findings[: (2 if depth == "deep" else 1)]:
                pg = f" (p.{f.page_ref})" if f.page_ref else ""
                finding_lines.append(f"- \"[{idx}]{pg}\" — \"{f.statement}\"")
    findings = "\n".join(finding_lines) or (
        "No extracted findings available yet. Upload PDFs to populate finding excerpts."
    )

    # 5. Limitations & conflicting conditions
    lim_lines: list[str] = []
    for p in papers:
        a = analyses.get(p.id)
        if a and a.limitations:
            idx = ref_num[p.id]
            for lim in a.limitations[: (2 if depth == "deep" else 1)]:
                pg = f" (p.{lim.page_ref})" if lim.page_ref else ""
                lim_lines.append(f"- **[{idx}]{pg}**: \"{lim.statement}\"")
    if len(dataset_counts) >= 2:
        lim_lines.append(
            "\n*Comparability note:* Papers span multiple distinct datasets; numerical results "
            "should not be compared as directly equivalent without aligned evaluation protocols."
        )
    limitations = "\n".join(lim_lines) or "No explicit limitation statements extracted yet."

    # 6. Trends & potential research gaps
    top_model = model_text.split(" (")[0] if model_counts else "not yet extracted"
    trends = (
        f"Across {len(papers)} collected paper(s) spanning {year_span}, the most frequently "
        f"studied methods are {top_model}. "
        "Combine this review with the Research Gap Explorer to investigate repeated limitations "
        "and sparse Model × Dataset cells."
    )

    sections = [
        {"key": "introduction", "title": "1. Introduction", "content_md": intro},
        {
            "key": "existing_approaches",
            "title": "2. Existing Approaches & Methodologies",
            "content_md": approaches,
        },
        {
            "key": "datasets_metrics",
            "title": "3. Models, Datasets & Evaluation Metrics",
            "content_md": datasets_sec,
        },
        {"key": "key_findings", "title": "4. Key Findings", "content_md": findings},
        {
            "key": "limitations",
            "title": "5. Limitations & Conflicting Evidence",
            "content_md": limitations,
        },
        {
            "key": "trends_gaps",
            "title": "6. Research Trends & Potential Gaps",
            "content_md": trends,
        },
    ]
    return sections, refs
