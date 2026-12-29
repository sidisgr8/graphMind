"""Real PyMuPDF document extractor with heading, abstract, metadata & reference extraction."""

import re
from dataclasses import dataclass, field

import fitz  # PyMuPDF

_SECTION_RE = re.compile(
    r"^(?:\d+(?:\.\d+)*\.?\s+)?"
    r"(abstract|introduction|background|related work|literature review|methodology|methods|"
    r"approach|architecture|system design|experimental setup|experiments|evaluation|results|"
    r"discussion|limitations|future work|conclusion|conclusions|acknowledgements|references)\b",
    re.IGNORECASE,
)
_NUMBERED_HEADING_RE = re.compile(r"^\d+(?:\.\d+)*\s+[A-Z][^\n]{2,80}$")
_REF_ENTRY_RE = re.compile(r"^\s*(?:\[\d+\]|\d+\.)\s+.{15,}", re.MULTILINE)
_WS_RE = re.compile(r"[ \t]+")


@dataclass
class ExtractedSection:
    heading: str
    page_start: int
    page_end: int
    text: str


@dataclass
class ExtractedPage:
    page_number: int  # 1-indexed
    text: str
    char_count: int


@dataclass
class ExtractedDocument:
    title: str
    authors: list[str]
    abstract: str | None
    page_count: int
    ocr_needed: bool
    ocr_used: bool
    pages: list[ExtractedPage] = field(default_factory=list)
    sections: list[ExtractedSection] = field(default_factory=list)
    references: list[str] = field(default_factory=list)
    full_text: str = ""
    language: str = "en"


def _clean_line(line: str) -> str:
    return _WS_RE.sub(" ", line).strip()


def _detect_heading(line: str) -> bool:
    stripped = line.strip()
    if not stripped or len(stripped) > 100 or stripped.endswith("."):
        return False
    if _SECTION_RE.match(stripped) and len(stripped.split()) <= 8:
        return True
    if _NUMBERED_HEADING_RE.match(stripped) and len(stripped.split()) <= 10:
        return True
    return False


def extract_pdf_document(
    pdf_bytes: bytes, fallback_filename: str = "document.pdf"
) -> ExtractedDocument:
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        page_count = doc.page_count
        meta = doc.metadata or {}

        pages: list[ExtractedPage] = []
        raw_page_texts: list[str] = []
        total_chars = 0

        for idx in range(page_count):
            page = doc.load_page(idx)
            text = (page.get_text("text") or "").strip()
            pages.append(ExtractedPage(page_number=idx + 1, text=text, char_count=len(text)))
            raw_page_texts.append(text)
            total_chars += len(text)

        avg_chars = total_chars / max(page_count, 1)
        ocr_needed = avg_chars < 50.0

        # Build sections sequentially across pages while retaining exact page ranges
        sections: list[ExtractedSection] = []
        current_heading = "Header"
        current_page_start = 1
        current_page_end = 1
        current_lines: list[str] = []

        for page in pages:
            for raw_line in page.text.splitlines():
                line = _clean_line(raw_line)
                if not line:
                    continue
                if _detect_heading(line):
                    if current_lines:
                        sections.append(
                            ExtractedSection(
                                heading=current_heading,
                                page_start=current_page_start,
                                page_end=current_page_end,
                                text="\n".join(current_lines).strip(),
                            )
                        )
                    current_heading = line
                    current_page_start = page.page_number
                    current_page_end = page.page_number
                    current_lines = []
                else:
                    current_lines.append(line)
                    current_page_end = page.page_number

        if current_lines:
            sections.append(
                ExtractedSection(
                    heading=current_heading,
                    page_start=current_page_start,
                    page_end=current_page_end,
                    text="\n".join(current_lines).strip(),
                )
            )

        # Title extraction: prefer PDF metadata, else first substantive line on page 1
        title = (meta.get("title") or "").strip()
        if not title or len(title) < 4:
            first_lines = [
                _clean_line(ln)
                for ln in (pages[0].text.splitlines() if pages else [])
                if len(_clean_line(ln)) >= 8
            ]
            title = first_lines[0][:240] if first_lines else fallback_filename.removesuffix(".pdf")

        # Author extraction from PDF metadata
        authors: list[str] = []
        raw_author = (meta.get("author") or "").strip()
        if raw_author:
            parts = re.split(r"[;,]| and ", raw_author)
            authors = [p.strip() for p in parts if len(p.strip()) >= 2][:25]

        # Abstract extraction from detected Abstract section
        abstract: str | None = None
        for sec in sections:
            if sec.heading.lower().lstrip("0123456789. ").startswith("abstract"):
                abstract = sec.text[:3000].strip() or None
                break

        # References extraction from References section
        references: list[str] = []
        for sec in sections:
            if sec.heading.lower().lstrip("0123456789. ").startswith("references"):
                matches = _REF_ENTRY_RE.findall(sec.text)
                if matches:
                    references = [m.strip()[:500] for m in matches[:60]]
                else:
                    lines = [ln.strip() for ln in sec.text.splitlines() if len(ln.strip()) > 20]
                    references = lines[:40]
                break

        return ExtractedDocument(
            title=title[:600],
            authors=authors,
            abstract=abstract,
            page_count=page_count,
            ocr_needed=ocr_needed,
            ocr_used=False,
            pages=pages,
            sections=sections,
            references=references,
            full_text="\n\n".join(raw_page_texts).strip(),
        )
    finally:
        doc.close()
