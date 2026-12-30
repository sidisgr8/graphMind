"""Entity normalization and structured relationship extraction with full provenance."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass

from services.api.models.document import PaperMetadata
from services.api.models.research import ResearchPaper
from services.document_engine.analyzer import (
    _KNOWN_DATASETS_RE,
    _KNOWN_METRICS_RE,
    _SENTENCE_SPLIT_RE,
    StructuredPaperAnalysis,
)

_CANON_RE = re.compile(r"[^a-z0-9]+")
_ABSTRACT_MODELS_RE = re.compile(
    r"\b(Hyper-RAG|F-GraphRAG|QA-GraphRAG|LightRAG|GraphRAG|Adaptive\s+GraphRAG|"
    r"GPT-4o?|GPT-3\.5|LLaMA-?\d?|Llama-?\d?|Gemini(?:\s+[\d.]+)?|Claude|"
    r"BERT|RoBERTa|DeBERTa|T5|BART|BM25|DPR|ColBERT|RAG|Transformer|"
    r"Cross-Encoder|Bi-Encoder|GNN|Graph\s+Neural\s+Networks?|ResNet|ViT|"
    r"Hypergraph|LLM|Large\s+Language\s+Models?|"
    # Cross-disciplinary scientific instruments, methods, targets & molecules
    r"JWST|James\s+Webb(?:\s+Space\s+Telescope)?|HST|Hubble|TRAPPIST-\d[a-z]?|K2-18b|"
    r"Proxima\s+b|transmission\s+spectroscopy|biosignature(?:s)?|false\s+positive(?:s)?|"
    r"habitable\s+zone|M\s+dwarfs?|O2-O2|O2|CH4|CO2|H2O|O3|N2O|NH3|SO2|DMS|"
    r"methane|ozone|oxygen|carbon\s+dioxide|water\s+vapor|"
    r"PTAS|phase-targeted\s+auditory\s+stimulation|slow-wave\s+sleep|REM\s+sleep|"
    r"sleep\s+spindles?|K-complexes?|hippocampus|hippocampal|memory\s+consolidation|"
    r"CRISPR|Cas9|fMRI|EEG|MRI|PET|RCT|randomized\s+controlled\s+trial)\b",
    re.IGNORECASE,
)
_FINDING_KW = (
    "outperform",
    "improve",
    "achiev",
    "reduc",
    "demonstrat",
    "show that",
    "higher accuracy",
    "maintain",
    "fewer tokens",
    "boost",
    "restores",
    "enhances",
)
_LIMITATION_KW = (
    "limitation",
    "drawback",
    "fails to",
    "failure pattern",
    "major challenge",
    "faces two major challenges",
    "remains controversial",
    "unclear whether",
    "little work has been done",
    "cannot reliably",
    "suffer from",
    "struggles with",
    "high latency",
    "computational cost",
    "sensitivity to",
    "bias",
    "semantic compression",
    "impairs",
    "not episodic memory",
)


def _clip_word_boundary(text: str, max_len: int = 138) -> str:
    clean = re.sub(r"\s+", " ", text.strip())
    if len(clean) <= max_len:
        return clean
    clipped = clean[:max_len].rsplit(" ", 1)[0].rstrip(" ,;:-")
    return f"{clipped}…" if clipped else f"{clean[:max_len]}…"


def _norm_model_label(raw: str) -> str:
    cleaned = re.sub(r"\s+", " ", raw.strip())
    low = cleaned.lower()
    canonical_map = {
        "llm": "LLM",
        "large language model": "LLM",
        "large language models": "LLM",
        "rag": "RAG",
        "graphrag": "GraphRAG",
        "lightrag": "LightRAG",
        "hyper-rag": "Hyper-RAG",
        "f-graphrag": "F-GraphRAG",
        "qa-graphrag": "QA-GraphRAG",
        "adaptive graphrag": "Adaptive GraphRAG",
        "bm25": "BM25",
        "gnn": "GNN",
        "graph neural network": "GNN",
        "graph neural networks": "GNN",
        "hypergraph": "Hypergraph",
        "bert": "BERT",
        "roberta": "RoBERTa",
        "deberta": "DeBERTa",
        "dpr": "DPR",
        "colbert": "ColBERT",
        "bart": "BART",
        "t5": "T5",
        "vit": "ViT",
        "resnet": "ResNet",
        "jwst": "JWST",
        "james webb": "JWST",
        "james webb space telescope": "JWST",
        "hst": "Hubble (HST)",
        "hubble": "Hubble (HST)",
        "biosignature": "Biosignatures",
        "biosignatures": "Biosignatures",
        "false positive": "False positives",
        "false positives": "False positives",
        "oxygen": "O₂ (Oxygen)",
        "o2": "O₂ (Oxygen)",
        "o2-o2": "O₂–O₂ dimer",
        "methane": "CH₄ (Methane)",
        "ch4": "CH₄ (Methane)",
        "carbon dioxide": "CO₂",
        "co2": "CO₂",
        "water vapor": "H₂O",
        "h2o": "H₂O",
        "ozone": "O₃ (Ozone)",
        "o3": "O₃ (Ozone)",
        "n2o": "N₂O",
        "nh3": "NH₃",
        "so2": "SO₂",
        "dms": "DMS",
        "m dwarf": "M dwarfs",
        "m dwarfs": "M dwarfs",
        "ptas": "PTAS",
        "phase-targeted auditory stimulation": "PTAS",
        "hippocampal": "Hippocampus",
        "hippocampus": "Hippocampus",
        "sleep spindle": "Sleep spindles",
        "sleep spindles": "Sleep spindles",
        "k-complex": "K-complexes",
        "k-complexes": "K-complexes",
    }
    return canonical_map.get(low, cleaned)


def _extract_from_abstract(
    paper: ResearchPaper,
    paper_key: str,
) -> tuple[list[ExtractedNode], list[ExtractedEdge]]:
    """Deterministically extract grounded entities from title + abstract when no PDF exists."""
    nodes: list[ExtractedNode] = []
    edges: list[ExtractedEdge] = []
    text = f"{paper.title}. {paper.abstract or ''}".strip()
    if not text or len(text) < 25:
        return nodes, edges

    seen_models: set[str] = set()
    for match in _ABSTRACT_MODELS_RE.finditer(text):
        label = _norm_model_label(match.group(0))
        mkey = canonicalize(label)
        if mkey in seen_models:
            continue
        seen_models.add(mkey)
        nodes.append(ExtractedNode(node_type="Model", canonical_key=mkey, label=label))
        edges.append(
            ExtractedEdge(
                source_type="Paper",
                source_key=paper_key,
                target_type="Model",
                target_key=mkey,
                relation_type="USES_METHOD",
                source_paper_id=paper.id,
                evidence_snippet=f"Mentioned in title/abstract: {label}",
                confidence=0.78,
                extraction_method="abstract_extractive",
            )
        )
        if len(seen_models) >= 6:
            break

    seen_datasets: set[str] = set()
    for match in _KNOWN_DATASETS_RE.finditer(text):
        label = match.group(0)
        dkey = canonicalize(label)
        if dkey in seen_datasets:
            continue
        seen_datasets.add(dkey)
        nodes.append(ExtractedNode(node_type="Dataset", canonical_key=dkey, label=label))
        edges.append(
            ExtractedEdge(
                source_type="Paper",
                source_key=paper_key,
                target_type="Dataset",
                target_key=dkey,
                relation_type="EVALUATED_ON",
                source_paper_id=paper.id,
                evidence_snippet=f"Dataset mentioned in abstract: {label}",
                confidence=0.80,
                extraction_method="abstract_extractive",
            )
        )

    seen_metrics: set[str] = set()
    for match in _KNOWN_METRICS_RE.finditer(text):
        label = match.group(0)
        mkey = canonicalize(label)
        if mkey in seen_metrics:
            continue
        seen_metrics.add(mkey)
        nodes.append(ExtractedNode(node_type="Metric", canonical_key=mkey, label=label))
        edges.append(
            ExtractedEdge(
                source_type="Paper",
                source_key=paper_key,
                target_type="Metric",
                target_key=mkey,
                relation_type="EVALUATED_ON",
                source_paper_id=paper.id,
                evidence_snippet=f"Metric mentioned in abstract: {label}",
                confidence=0.78,
                extraction_method="abstract_extractive",
            )
        )

    # Extract up to 1 concise finding & 1 concise limitation verbatim from the abstract
    if paper.abstract:
        sentences = [
            s.strip().replace("\n", " ")
            for s in _SENTENCE_SPLIT_RE.split(paper.abstract.strip())
            if 30 <= len(s.strip()) <= 320
        ]
        found_finding = False
        found_lim = False
        for sent in sentences:
            low = sent.lower()
            is_lim = any(k in low for k in _LIMITATION_KW)
            is_find = any(k in low for k in _FINDING_KW)
            if not found_lim and is_lim:
                found_lim = True
                lkey = canonicalize(f"{paper.id}-abs-l-0")
                nodes.append(
                    ExtractedNode(
                        node_type="Limitation",
                        canonical_key=lkey,
                        label=_clip_word_boundary(sent, 138),
                        paper_id=paper.id,
                        properties={"full_statement": sent},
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
                        evidence_snippet=sent[:400],
                        confidence=0.72,
                        extraction_method="abstract_extractive",
                    )
                )
            elif not found_finding and is_find:
                found_finding = True
                fkey = canonicalize(f"{paper.id}-abs-f-0")
                nodes.append(
                    ExtractedNode(
                        node_type="Finding",
                        canonical_key=fkey,
                        label=_clip_word_boundary(sent, 138),
                        paper_id=paper.id,
                        properties={"full_statement": sent},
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
                        evidence_snippet=sent[:400],
                        confidence=0.74,
                        extraction_method="abstract_extractive",
                    )
                )
            if found_finding and found_lim:
                break

    return nodes, edges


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
    paper_props: dict[str, object] = {
        "venue": paper.venue,
        "doi": paper.canonical_doi,
        "arxiv_id": paper.arxiv_id,
        "citation_count": paper.citation_count,
    }
    if len(paper.title) > 260:
        paper_props["full_title"] = paper.title
    nodes.append(
        ExtractedNode(
            node_type="Paper",
            canonical_key=paper_key,
            label=paper.title[:260],
            year=paper.publication_year,
            paper_id=paper.id,
            properties=paper_props,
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

    # Structured analysis entities & provenance relationships (or grounded abstract fallback)
    if metadata and metadata.structured_analysis_json:
        try:
            analysis = StructuredPaperAnalysis.model_validate_json(
                metadata.structured_analysis_json
            )
        except Exception:
            analysis = None
    else:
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
                        label=_clip_word_boundary(finding.statement, 138),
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
                        label=_clip_word_boundary(lim.statement, 138),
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
    else:
        abs_nodes, abs_edges = _extract_from_abstract(paper, paper_key)
        nodes.extend(abs_nodes)
        edges.extend(abs_edges)

    return nodes, edges
