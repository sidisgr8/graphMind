"""Structure-aware deterministic document chunker preserving page and character spans."""

import hashlib
from dataclasses import dataclass

from services.document_engine.extractor import ExtractedDocument


@dataclass
class TextChunk:
    chunk_index: int
    section_heading: str
    page_start: int
    page_end: int
    char_start: int
    char_end: int
    content: str
    content_hash: str
    token_count: int


def _estimate_tokens(text: str) -> int:
    # Fast deterministic approximation (~4 chars/token for English academic prose)
    return max(1, len(text) // 4)


def chunk_document(
    doc: ExtractedDocument,
    target_chars: int = 1800,
    overlap_chars: int = 240,
) -> list[TextChunk]:
    """Split extracted sections into overlapping chunks with exact provenance."""
    chunks: list[TextChunk] = []
    global_cursor = 0
    chunk_idx = 0

    source_sections = doc.sections
    if not source_sections and doc.full_text:
        from services.document_engine.extractor import ExtractedSection

        source_sections = [
            ExtractedSection(
                heading="Body",
                page_start=1,
                page_end=max(1, doc.page_count),
                text=doc.full_text,
            )
        ]

    for section in source_sections:
        text = section.text.strip()
        if not text:
            continue

        start = 0
        text_len = len(text)
        while start < text_len:
            end = min(text_len, start + target_chars)
            if end < text_len:
                # Prefer cutting on paragraph or sentence boundary
                para_break = text.rfind("\n", start + int(target_chars * 0.55), end)
                sent_break = text.rfind(". ", start + int(target_chars * 0.55), end)
                cut = max(para_break, sent_break)
                if cut > start:
                    end = cut + 1

            piece = text[start:end].strip()
            if piece:
                # Interpolate page span within multi-page section
                span_pages = max(0, section.page_end - section.page_start)
                frac_start = start / max(text_len, 1)
                frac_end = end / max(text_len, 1)
                p_start = section.page_start + int(frac_start * span_pages)
                p_end = min(section.page_end, section.page_start + int(frac_end * span_pages))

                digest = hashlib.sha256(piece.encode("utf-8")).hexdigest()
                chunks.append(
                    TextChunk(
                        chunk_index=chunk_idx,
                        section_heading=section.heading[:240],
                        page_start=p_start,
                        page_end=max(p_start, p_end),
                        char_start=global_cursor + start,
                        char_end=global_cursor + end,
                        content=piece,
                        content_hash=digest,
                        token_count=_estimate_tokens(piece),
                    )
                )
                chunk_idx += 1

            if end >= text_len:
                break
            next_start = max(start + 1, end - overlap_chars)
            start = next_start

        global_cursor += text_len + 2

    return chunks
