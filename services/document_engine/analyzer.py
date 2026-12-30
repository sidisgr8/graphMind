"""Structured 10-field paper analyzer.

Uses an honest deterministic extractive analyzer directly grounded in extracted PDF
sections and page numbers when LLM_PROVIDER is unset. Never invents metrics or findings.
"""

import re
from typing import Literal

from pydantic import BaseModel, Field

from services.document_engine.extractor import ExtractedDocument

_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+")

_KNOWN_DATASETS_RE = re.compile(
    r"\b(ImageNet|GLUE|SuperGLUE|SQuAD|Natural Questions|NQ|TriviaQA|HotpotQA|"
    r"MS MARCO|BEIR|MMLU|GSM8K|HumanEval|WikiText|CIFAR-10|CIFAR-100|MNIST|"
    r"MS-COCO|PubMed|SciFact|FEVER|MuSiQue|2WikiMultiHopQA|KILT)\b"
)
# Match uppercase acronyms case-sensitively so words like "map" or "em" don't false-match.
_KNOWN_METRICS_RE = re.compile(
    r"\b(F1|EM|Exact Match|BLEU|ROUGE-?[12L]?|BERTScore|MRR|nDCG@?\d*|NDCG|MAP|"
    r"Recall@?\d*|Precision@?\d*|AUROC|AUC|[Aa]ccuracy|[Pp]erplexity|[Ll]atency|[Tt]hroughput)\b"
)


class AnalysisItem(BaseModel):
    statement: str
    page_ref: int | None = None
    section: str | None = None


class StructuredPaperAnalysis(BaseModel):
    analysis_mode: Literal["extractive_no_llm", "llm"] = "extractive_no_llm"
    disclaimer: str
    short_summary: str
    detailed_summary: str
    technical_explanation: str
    research_problem: list[AnalysisItem] = Field(default_factory=list)
    research_objective: list[AnalysisItem] = Field(default_factory=list)
    proposed_methodology: list[AnalysisItem] = Field(default_factory=list)
    models_or_algorithms: list[str] = Field(default_factory=list)
    datasets: list[str] = Field(default_factory=list)
    evaluation_metrics: list[str] = Field(default_factory=list)
    key_findings: list[AnalysisItem] = Field(default_factory=list)
    limitations: list[AnalysisItem] = Field(default_factory=list)
    future_work: list[AnalysisItem] = Field(default_factory=list)
    key_contributions: list[AnalysisItem] = Field(default_factory=list)
    important_references: list[str] = Field(default_factory=list)


def _match_sentences(
    doc: ExtractedDocument,
    keywords: tuple[str, ...],
    section_hints: tuple[str, ...] = (),
    max_items: int = 4,
) -> list[AnalysisItem]:
    items: list[AnalysisItem] = []
    seen: set[str] = set()

    for sec in doc.sections:
        sec_low = sec.heading.lower()
        in_hinted_section = any(h in sec_low for h in section_hints)
        if sec_low.lstrip("0123456789. ").startswith("references"):
            continue
        for sentence in _SENTENCE_SPLIT_RE.split(sec.text):
            cleaned = sentence.strip().replace("\n", " ")
            if len(cleaned) < 28 or len(cleaned) > 420:
                continue
            low = cleaned.lower()
            if in_hinted_section or any(kw in low for kw in keywords):
                norm = low[:80]
                if norm in seen:
                    continue
                seen.add(norm)
                items.append(
                    AnalysisItem(
                        statement=cleaned,
                        page_ref=sec.page_start,
                        section=sec.heading,
                    )
                )
                if len(items) >= max_items:
                    return items
    return items


def analyze_paper_extractive(doc: ExtractedDocument) -> StructuredPaperAnalysis:
    """Build a strictly grounded 10-field summary without calling an external LLM."""
    short_src = doc.abstract or (doc.sections[0].text if doc.sections else doc.full_text)
    short_sentences = _SENTENCE_SPLIT_RE.split(short_src.replace("\n", " ").strip())
    short_summary = " ".join(s.strip() for s in short_sentences[:2] if s.strip())[:520]
    if not short_summary:
        short_summary = "Insufficient extractable text to summarize this document."

    detailed_parts = [s.strip() for s in short_sentences[:6] if s.strip()]
    detailed_summary = " ".join(detailed_parts)[:1400] or short_summary

    problem = _match_sentences(
        doc,
        ("problem", "challenge", "however", "struggle", "hallucinat", "bottleneck"),
        section_hints=("introduction", "abstract"),
    )
    objective = _match_sentences(
        doc,
        ("we propose", "this paper", "our goal", "objective", "we introduce", "we present"),
        section_hints=("abstract", "introduction"),
    )
    methodology = _match_sentences(
        doc,
        ("architecture", "pipeline", "algorithm", "approach", "method", "framework", "train"),
        section_hints=("method", "approach", "architecture", "system"),
    )
    findings = _match_sentences(
        doc,
        ("outperform", "improve", "result", "achieve", "demonstrate", "show that", "reduc"),
        section_hints=("result", "evaluation", "experiment", "conclusion"),
    )
    limitations = _match_sentences(
        doc,
        ("limitation", "drawback", "fail", "constraint", "cost", "latency", "sensitive"),
        section_hints=("limitation", "discussion"),
    )
    future_work = _match_sentences(
        doc,
        ("future work", "future research", "remain open", "next step", "extend this"),
        section_hints=("future", "conclusion"),
    )
    contributions = _match_sentences(
        doc,
        ("contribut", "novel", "first to", "key finding", "we release"),
        section_hints=("introduction", "conclusion"),
    )

    datasets = sorted({m.group(0) for m in _KNOWN_DATASETS_RE.finditer(doc.full_text)})[:15]
    metrics = sorted({m.group(0) for m in _KNOWN_METRICS_RE.finditer(doc.full_text)})[:15]

    model_candidates = re.findall(
        r"\b(GPT-4o?|GPT-3\.5|LLaMA-?\d?|Llama-?\d?|BERT|RoBERTa|DeBERTa|T5|BART|BM25|"
        r"DPR|ColBERT|GraphRAG|RAG|Transformer|Cross-Encoder|Bi-Encoder|ResNet|ViT)\b",
        doc.full_text,
    )
    models = sorted(set(model_candidates))[:15]

    tech_expl = (
        methodology[0].statement
        if methodology
        else "No explicit methodology section sentences were matched during extraction."
    )

    return StructuredPaperAnalysis(
        analysis_mode="extractive_no_llm",
        disclaimer=(
            "Generated via deterministic extractive analysis directly from PDF text "
            "(no LLM provider configured). Statements are verbatim excerpts with page numbers."
        ),
        short_summary=short_summary,
        detailed_summary=detailed_summary,
        technical_explanation=tech_expl,
        research_problem=problem,
        research_objective=objective,
        proposed_methodology=methodology,
        models_or_algorithms=models,
        datasets=datasets,
        evaluation_metrics=metrics,
        key_findings=findings,
        limitations=limitations,
        future_work=future_work,
        key_contributions=contributions,
        important_references=doc.references[:12],
    )
