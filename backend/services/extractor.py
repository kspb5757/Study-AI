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


def extract_text(file):
    """Extract text from a Werkzeug upload or file-like object.

    PDF image scans produce an empty string, which callers can report clearly.
    """
    filename = getattr(file, "filename", "") or getattr(file, "name", "")
    extension = Path(filename).suffix.lower()
    contents = file.read()
    if hasattr(file, "seek"):
        file.seek(0)

    if extension == ".txt":
        text = contents.decode("utf-8-sig", errors="replace")
    elif extension == ".pdf":
        reader = PdfReader(BytesIO(contents))
        text = "\n\n".join(page.extract_text() or "" for page in reader.pages)
    elif extension == ".docx":
        document = Document(BytesIO(contents))
        text = "\n\n".join(paragraph.text for paragraph in document.paragraphs)
    else:
        raise ValueError("Choose a PDF, DOCX, or TXT file.")

    return clean_whitespace(text)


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
