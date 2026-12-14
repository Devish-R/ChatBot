"""PDF validation, PyMuPDF text extraction, and page-aware chunking."""

from dataclasses import dataclass
import os
from pathlib import Path
import sys

if sys.platform == "win32" and hasattr(os, "add_dll_directory"):
    _scripts_dir = Path(sys.executable).parent
    if _scripts_dir.is_dir():
        os.add_dll_directory(str(_scripts_dir))

import fitz  # PyMuPDF
from fastapi import HTTPException, status

ALLOWED_CONTENT_TYPES = {"application/pdf", "application/x-pdf", "application/octet-stream", ""}


@dataclass(frozen=True)
class TextChunk:
    """A single chunk of extracted PDF text with its 1-based page number."""

    chunk_index: int
    page_number: int
    content: str


def validate_pdf_upload(
    filename: str,
    content_type: str | None,
    data: bytes,
    max_size_bytes: int,
) -> int:
    """
    Validate file extension, MIME type, size, magic header, and PyMuPDF readability.

    Returns:
        Number of pages in the validated PDF.
    """
    ext = Path(filename).suffix.lower()
    if ext != ".pdf":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file '{filename}'. Only .pdf files are allowed.",
        )

    normalized_ct = (content_type or "").split(";")[0].strip().lower()
    if normalized_ct not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid content type for '{filename}'. Only PDF files are supported.",
        )

    if not data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File '{filename}' is empty.",
        )

    if len(data) > max_size_bytes:
        max_mb = max_size_bytes // (1024 * 1024)
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File '{filename}' exceeds the {max_mb} MB size limit.",
        )

    if not data.lstrip().startswith(b"%PDF-"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File '{filename}' is not a valid PDF document.",
        )

    try:
        with fitz.open(stream=data, filetype="pdf") as doc:
            page_count = doc.page_count
            if page_count <= 0:
                raise ValueError("Empty PDF")
            return page_count
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File '{filename}' could not be parsed as a valid PDF.",
        )


def extract_pages_from_pdf(data: bytes) -> list[tuple[int, str]]:
    """Extract non-empty text per 1-based page number using PyMuPDF."""
    pages: list[tuple[int, str]] = []
    with fitz.open(stream=data, filetype="pdf") as doc:
        for index, page in enumerate(doc, start=1):
            text = (page.get_text("text") or "").strip()
            if text:
                pages.append((index, text))

    if not pages:
        raise ValueError("No extractable text was found in this PDF (it may be scanned or image-only).")
    return pages


def chunk_pages(
    pages: list[tuple[int, str]],
    chunk_size: int = 1000,
    overlap: int = 150,
) -> list[TextChunk]:
    """Split extracted page texts into overlapping chunks while preserving page numbers."""
    if chunk_size <= overlap:
        raise ValueError("chunk_size must be greater than overlap.")

    chunks: list[TextChunk] = []
    chunk_idx = 0

    for page_number, raw_text in pages:
        normalized = " ".join(raw_text.split())
        if not normalized:
            continue

        start = 0
        text_len = len(normalized)
        while start < text_len:
            end = min(start + chunk_size, text_len)
            if end < text_len:
                # Prefer breaking on a word boundary near the end of the window
                boundary = normalized.rfind(" ", start + chunk_size // 2, end)
                if boundary > start:
                    end = boundary

            segment = normalized[start:end].strip()
            if segment:
                chunks.append(
                    TextChunk(
                        chunk_index=chunk_idx,
                        page_number=page_number,
                        content=segment,
                    )
                )
                chunk_idx += 1

            if end >= text_len:
                break
            start = max(end - overlap, start + 1)

    return chunks
