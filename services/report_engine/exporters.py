"""Export generators for Markdown, structured CSV, JSON, and real PDF (via PyMuPDF)."""

import csv
import io
import json
import re

import fitz  # PyMuPDF

_SUB_MAP = str.maketrans("₀₁₂₃₄₅₆₇₈₉₋₊", "0123456789-+")


def _pdf_safe_text(text: str) -> str:
    """Strip inline Markdown formatting and normalize subscripts for Helvetica PDF fonts."""
    s = text.replace("**", "").replace("`", "")
    s = re.sub(r"\*([^*\n]+)\*", r"\1", s)
    s = (
        s.translate(_SUB_MAP)
        .replace("–", "-")
        .replace("—", "-")
        .replace("“", '"')
        .replace("”", '"')
    )
    return s


def export_markdown(title: str, content_md: str) -> bytes:
    doc = f"# {title}\n\n{content_md.strip()}\n"
    return doc.encode("utf-8")


def export_json(title: str, structured: dict[str, object]) -> bytes:
    payload = {"title": title, "data": structured}
    return json.dumps(payload, indent=2, ensure_ascii=False).encode("utf-8")


def export_csv(structured: dict[str, object]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf)

    # 1. Comparison matrices -> Dimension x Paper columns
    rows = structured.get("rows")
    papers = structured.get("papers")
    if isinstance(rows, list) and isinstance(papers, list):
        paper_titles = [str(p.get("title", "Paper")) for p in papers if isinstance(p, dict)]
        writer.writerow(["Dimension"] + paper_titles)
        for row in rows:
            if not isinstance(row, dict):
                continue
            label = str(row.get("label", row.get("dimension", "")))
            cells = row.get("cells") or []
            values = [str(c.get("value", "")) for c in cells if isinstance(c, dict)]
            writer.writerow([label] + values)
        return buf.getvalue().encode("utf-8")

    # 2. List of records (gaps, hypotheses, review sections, etc.) -> proper flat columns!
    for list_key in ("gaps", "hypotheses", "sections", "items"):
        records = structured.get(list_key)
        if isinstance(records, list) and records and all(isinstance(r, dict) for r in records):
            col_order: list[str] = []
            for rec in records:
                for k in rec:
                    if k not in col_order:
                        col_order.append(k)
            writer.writerow(col_order)
            for rec in records:
                row_vals = []
                for k in col_order:
                    v = rec.get(k, "")
                    if isinstance(v, list):
                        row_vals.append("; ".join(str(x) for x in v))
                    elif isinstance(v, dict):
                        row_vals.append(json.dumps(v, ensure_ascii=False))
                    else:
                        row_vals.append(str(v))
                writer.writerow(row_vals)
            return buf.getvalue().encode("utf-8")

    # 3. Fallback: single flat key/value table
    writer.writerow(["Field", "Value"])
    for key, val in structured.items():
        if isinstance(val, list):
            serialized = "; ".join(str(x) for x in val)
        elif isinstance(val, dict):
            serialized = json.dumps(val, ensure_ascii=False)
        else:
            serialized = str(val)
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
    safe_title = _pdf_safe_text(title)[:90]
    page.insert_text((margin, y + 18), safe_title, fontsize=16, fontname="helv")
    y += 34
    page.draw_line((margin, y), (margin + usable_w, y), width=0.8, color=(0.11, 0.24, 0.35))
    y += 18

    plain_lines = _pdf_safe_text(content_md).splitlines()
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
