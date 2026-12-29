"""Entity normalization and structured relationship extraction with full provenance."""

import json
import re
from dataclasses import dataclass

from services.api.models.document import PaperMetadata
from services.api.models.research import ResearchPaper
from services.document_engine.analyzer import StructuredPaperAnalysis

_CANON_RE = re.compile(r"[^a-z0-9]+")


def canonicalize(text: str) -> str:
    return _CANON_RE.sub("-", text.strip().lower()).strip("-")[:200] or "unknown"


@dataclass
class ExtractedNode:
    node_type: str
    canonical_key: str
    label: str
    year: int | None = None
    paper_id: str | None = None
    properties: dict[str, object] | None = None


@dataclass
class ExtractedEdge:
    source_type: str
    source_key: str
    target_type: str
    target_key: str
    relation_type: str
    source_paper_id: str
    page_ref: int | None = None
    evidence_snippet: str | None = None
    confidence: float = 0.85
    extraction_method: str = "metadata"


def extract_paper_graph(
    paper: ResearchPaper,
    metadata: PaperMetadata | None = None,
) -> tuple[list[ExtractedNode], list[ExtractedEdge]]:
    """Extract normalized entities and provenance-tagged relationships from one paper."""
    nodes: list[ExtractedNode] = []
    edges: list[ExtractedEdge] = []

    paper_key = paper.id
    nodes.append(
        ExtractedNode(
            node_type="Paper",
            canonical_key=paper_key,
            label=paper.title[:160],
            year=paper.publication_year,
            paper_id=paper.id,
            properties={
                "venue": paper.venue,
                "doi": paper.canonical_doi,
                "arxiv_id": paper.arxiv_id,
                "citation_count": paper.citation_count,
            },
        )
    )

    # Authors
    for author in sorted(paper.authors, key=lambda a: a.author_order)[:12]:
        akey = canonicalize(author.author_name)
        nodes.append(
            ExtractedNode(
                node_type="Author",
                canonical_key=akey,
                label=author.author_name[:120],
                properties={"affiliation": author.affiliation, "orcid": author.orcid},
            )
        )
        edges.append(
            ExtractedEdge(
                source_type="Paper",
                source_key=paper_key,
                target_type="Author",
                target_key=akey,
                relation_type="AUTHORED_BY",
                source_paper_id=paper.id,
                evidence_snippet=f"Authored by {author.author_name}",
                confidence=0.98,
                extraction_method="metadata",
            )
        )

    # Topics
    if paper.topics_json:
        try:
            topics = json.loads(paper.topics_json)
        except json.JSONDecodeError:
            topics = []
        for topic in topics[:6]:
            if not isinstance(topic, str) or not topic.strip():
                continue
            tkey = canonicalize(topic)
            nodes.append(ExtractedNode(node_type="Topic", canonical_key=tkey, label=topic[:120]))
            edges.append(
                ExtractedEdge(
                    source_type="Paper",
                    source_key=paper_key,
                    target_type="Topic",
                    target_key=tkey,
                    relation_type="INVESTIGATES",
                    source_paper_id=paper.id,
                    evidence_snippet=f"Scholarly topic metadata: {topic}",
                    confidence=0.9,
                    extraction_method="metadata",
                )
            )

    # Structured analysis entities & provenance relationships
    if metadata and metadata.structured_analysis_json:
        try:
            analysis = StructuredPaperAnalysis.model_validate_json(
                metadata.structured_analysis_json
            )
        except Exception:
            analysis = None

        if analysis is not None:
            for model in analysis.models_or_algorithms[:10]:
                mkey = canonicalize(model)
                nodes.append(ExtractedNode(node_type="Model", canonical_key=mkey, label=model))
                edges.append(
                    ExtractedEdge(
                        source_type="Paper",
                        source_key=paper_key,
                        target_type="Model",
                        target_key=mkey,
                        relation_type="USES_METHOD",
                        source_paper_id=paper.id,
                        evidence_snippet=f"Detected model/algorithm in PDF text: {model}",
                        confidence=0.82,
                        extraction_method="analysis_structured",
                    )
                )

            for dataset in analysis.datasets[:10]:
                dkey = canonicalize(dataset)
                nodes.append(ExtractedNode(node_type="Dataset", canonical_key=dkey, label=dataset))
                edges.append(
                    ExtractedEdge(
                        source_type="Paper",
                        source_key=paper_key,
                        target_type="Dataset",
                        target_key=dkey,
                        relation_type="EVALUATED_ON",
                        source_paper_id=paper.id,
                        evidence_snippet=f"Detected dataset mention in PDF text: {dataset}",
                        confidence=0.85,
                        extraction_method="analysis_structured",
                    )
                )

            for metric in analysis.evaluation_metrics[:8]:
                mkey = canonicalize(metric)
                nodes.append(ExtractedNode(node_type="Metric", canonical_key=mkey, label=metric))
                edges.append(
                    ExtractedEdge(
                        source_type="Paper",
                        source_key=paper_key,
                        target_type="Metric",
                        target_key=mkey,
                        relation_type="EVALUATED_ON",
                        source_paper_id=paper.id,
                        evidence_snippet=f"Detected evaluation metric in PDF text: {metric}",
                        confidence=0.8,
                        extraction_method="analysis_structured",
                    )
                )

            for idx, finding in enumerate(analysis.key_findings[:2]):
                fkey = canonicalize(f"{paper.id}-f-{idx}")
                nodes.append(
                    ExtractedNode(
                        node_type="Finding",
                        canonical_key=fkey,
                        label=finding.statement[:110],
                        paper_id=paper.id,
                        properties={"full_statement": finding.statement, "page": finding.page_ref},
                    )
                )
                edges.append(
                    ExtractedEdge(
                        source_type="Paper",
                        source_key=paper_key,
                        target_type="Finding",
                        target_key=fkey,
                        relation_type="REPORTS_FINDING",
                        source_paper_id=paper.id,
                        page_ref=finding.page_ref,
                        evidence_snippet=finding.statement[:400],
                        confidence=0.78,
                        extraction_method="analysis_structured",
                    )
                )

            for idx, lim in enumerate(analysis.limitations[:2]):
                lkey = canonicalize(f"{paper.id}-l-{idx}")
                nodes.append(
                    ExtractedNode(
                        node_type="Limitation",
                        canonical_key=lkey,
                        label=lim.statement[:110],
                        paper_id=paper.id,
                        properties={"full_statement": lim.statement, "page": lim.page_ref},
                    )
                )
                edges.append(
                    ExtractedEdge(
                        source_type="Paper",
                        source_key=paper_key,
                        target_type="Limitation",
                        target_key=lkey,
                        relation_type="IDENTIFIES_LIMITATION",
                        source_paper_id=paper.id,
                        page_ref=lim.page_ref,
                        evidence_snippet=lim.statement[:400],
                        confidence=0.78,
                        extraction_method="analysis_structured",
                    )
                )

    return nodes, edges
