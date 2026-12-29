"""Uploaded PDF file validation (extension, MIME, magic bytes, size limit, SHA-256)."""

import hashlib
from dataclasses import dataclass

from services.document_engine.storage import sanitize_filename

PDF_MAGIC = b"%PDF-"


@dataclass
class ValidatedPDF:
    filename: str
    content: bytes
    size_bytes: int
    sha256_hash: str
    mime_type: str = "application/pdf"


class PDFValidationError(ValueError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def validate_pdf_upload(
    filename: str,
    content: bytes,
    content_type: str | None = None,
    max_size_mb: int = 50,
) -> ValidatedPDF:
    safe_name = sanitize_filename(filename)
    if not safe_name.lower().endswith(".pdf"):
        raise PDFValidationError("INVALID_FILE_TYPE", "Only PDF files are currently supported.")

    if content_type and content_type.lower() not in {
        "application/pdf",
        "application/x-pdf",
        "application/octet-stream",
    }:
        raise PDFValidationError("INVALID_MIME_TYPE", f"Unsupported MIME type: {content_type}")

    size_bytes = len(content)
    if size_bytes == 0:
        raise PDFValidationError("EMPTY_FILE", "Uploaded file is empty.")

    max_bytes = max_size_mb * 1024 * 1024
    if size_bytes > max_bytes:
        raise PDFValidationError(
            "FILE_TOO_LARGE",
            f"PDF exceeds the maximum allowed size of {max_size_mb} MB.",
        )

    # Verify PDF magic bytes within the leading header window (spec allows minor whitespace/BOM)
    if PDF_MAGIC not in content[:1024]:
        raise PDFValidationError(
            "INVALID_PDF_HEADER",
            "File contents do not appear to be a valid PDF document.",
        )

    digest = hashlib.sha256(content).hexdigest()
    return ValidatedPDF(
        filename=safe_name,
        content=content,
        size_bytes=size_bytes,
        sha256_hash=digest,
    )
