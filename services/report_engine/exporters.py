"""Export generators for Markdown, CSV, JSON, and real PDF (via PyMuPDF)."""

import csv
import io
import json

import fitz  # PyMuPDF


def export_markdown(title: str, content_md: str) -> bytes:
    doc = f"# {title}\n\n{content_md.strip()}\n"
    return doc.encode("utf-8")


def export_json(title: str, structured: dict[str, object]) -> bytes:
    payload = {"title": title, "data": structured}
    return json.dumps(payload, indent=2, ensure_ascii=False).encode("utf-8")


def export_csv(structured: dict[str, object]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf)

    # Support comparison matrices natively; otherwise flatten top-level key/value rows
    rows = structured.get("rows")
    papers = structured.get("papers")
    if isinstance(rows, list) and isinstance(papers, list):
        paper_titles = [str(p.get("title", "Paper")) for p in papers if isinstance(p, dict)]
        header = ["Dimension"] + paper_titles
        writer.writerow(header)
        for row in rows:
            if not isinstance(row, dict):
                continue
            label = str(row.get("label", row.get("dimension", "")))
            cells = row.get("cells") or []
            values = [str(c.get("value", "")) for c in cells if isinstance(c, dict)]
            writer.writerow([label] + values)
    else:
        writer.writerow(["Field", "Value"])
        for key, val in structured.items():
            serialized = (
                json.dumps(val, ensure_ascii=False) if isinstance(val, (dict, list)) else str(val)
            )
            writer.writerow([key, serialized])

    return buf.getvalue().encode("utf-8")


def export_pdf(title: str, content_md: str) -> bytes:
    """Render a clean multi-page academic PDF using PyMuPDF."""
    doc = fitz.open()
    page_w, page_h = fitz.paper_size("a4")
    margin = 54
    usable_w = page_w - 2 * margin
    y = margin

    def _new_page() -> fitz.Page:
        nonlocal y
        p = doc.new_page(width=page_w, height=page_h)
        y = margin
        return p

    page = _new_page()
    # Title block
    page.insert_text((margin, y + 18), title[:90], fontsize=16, fontname="helv")
    y += 34
    page.draw_line((margin, y), (margin + usable_w, y), width=0.8, color=(0.11, 0.24, 0.35))
    y += 18

    plain_lines = content_md.replace("**", "").splitlines()
    for raw_line in plain_lines:
        line = raw_line.strip()
        if not line:
            y += 8
            if y > page_h - margin:
                page = _new_page()
            continue

        is_heading = line.startswith("#")
        text = line.lstrip("#").strip() if is_heading else line
        fontsize = 12 if is_heading else 9.5
        line_h = 16 if is_heading else 13

        # Simple deterministic character wrap so text never overflows right margin
        max_chars = 78 if is_heading else 96
        words = text.split()
        wrapped: list[str] = []
        current = ""
        for w in words:
            if len(current) + len(w) + 1 <= max_chars:
                current = f"{current} {w}".strip()
            else:
                if current:
                    wrapped.append(current)
                current = w
        if current:
            wrapped.append(current)

        for wl in wrapped:
            if y + line_h > page_h - margin:
                page = _new_page()
            page.insert_text((margin, y + line_h - 3), wl, fontsize=fontsize, fontname="helv")
            y += line_h
        if is_heading:
            y += 4

    out = doc.tobytes()
    doc.close()
    return out
