"""Text extraction and chunking for uploaded study materials."""

import re
from io import BytesIO
from pathlib import Path

from docx import Document
from pypdf import PdfReader


def clean_whitespace(text):
    """Normalize line endings and spacing without flattening paragraphs."""
    text = (text or "").replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[\t\f\v ]+", " ", text)
    text = re.sub(r" *\n *", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def split_into_pages(text, size=3000):
    """Split text into pseudo-pages of roughly `size` characters without overlap."""
    text = clean_whitespace(text)
    if not text:
        return []

    pages = []
    start = 0
    while start < len(text):
        end = min(start + size, len(text))
        if end < len(text):
            boundary = max(
                text.rfind("\n\n", start + size // 2, end),
                text.rfind("\n", start + size // 2, end),
                text.rfind(" ", start + size // 2, end),
            )
            if boundary > start:
                end = boundary
        page_text = text[start:end].strip()
        if page_text:
            pages.append({"page": len(pages) + 1, "text": page_text})
        if end >= len(text):
            break
        start = end
        while start < len(text) and text[start].isspace():
            start += 1
    return pages


def extract_text(file):
    """Extract paginated text from a Werkzeug upload or file-like object.

    Returns a list of ``{"page": int, "text": str}`` dicts.
    PDFs preserve 1-based real page numbers from pypdf; DOCX and TXT are split
    into pseudo-pages of roughly 3,000 characters. PDF image scans produce an
    empty list, which callers can report clearly.
    """
    filename = getattr(file, "filename", "") or getattr(file, "name", "")
    extension = Path(filename).suffix.lower()
    contents = Path(file).read_bytes() if isinstance(file, (str, Path)) else file.read()
    if hasattr(file, "seek"):
        file.seek(0)

    if extension == ".txt":
        text = contents.decode("utf-8-sig", errors="replace")
        return split_into_pages(text)
    elif extension == ".pdf":
        reader = PdfReader(BytesIO(contents))
        pages = []
        for page_number, page in enumerate(reader.pages, start=1):
            page_text = clean_whitespace(page.extract_text() or "")
            if page_text:
                pages.append({"page": page_number, "text": page_text})
        return pages
    elif extension == ".docx":
        document = Document(BytesIO(contents))
        text = "\n\n".join(paragraph.text for paragraph in document.paragraphs)
        return split_into_pages(text)
    else:
        raise ValueError("Choose a PDF, DOCX, or TXT file.")

def classify_pdf(contents, min_chars=40):
    """Classify every PDF page while preserving real page numbers."""
    reader = PdfReader(BytesIO(contents))
    result = []
    for number, page in enumerate(reader.pages, start=1):
        text = clean_whitespace(page.extract_text() or "")
        result.append({"page": number, "text": text, "kind": "text" if len(text) >= min_chars else "scan"})
    return result


def chunk_text(text, size=1500, overlap=150):
    """Split text into bounded chunks with overlap, preferring word boundaries."""
    if size <= 0 or overlap < 0 or overlap >= size:
        raise ValueError("Chunk size must be positive and overlap must be smaller than size.")
    text = clean_whitespace(text)
    if not text:
        return []

    chunks = []
    start = 0
    while start < len(text):
        end = min(start + size, len(text))
        if end < len(text):
            boundary = max(text.rfind("\n", start + size // 2, end), text.rfind(" ", start + size // 2, end))
            if boundary > start:
                end = boundary
        chunk = text[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end >= len(text):
            break
        start = max(start + 1, end - overlap)
    return chunks
