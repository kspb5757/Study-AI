"""Pure-Python BM25 retrieval over chunked study materials."""

import math
import re

STOP_WORDS = frozenset({
    "a", "an", "and", "are", "as", "at", "be", "but", "by", "can", "could",
    "did", "do", "does", "for", "from", "had", "has", "have", "he", "her",
    "here", "his", "how", "i", "if", "in", "into", "is", "it", "its", "just",
    "me", "more", "most", "my", "no", "not", "of", "on", "or", "our", "out",
    "over", "she", "should", "so", "some", "such", "than", "that", "the",
    "their", "them", "then", "there", "these", "they", "this", "those", "to",
    "too", "up", "us", "very", "was", "we", "were", "what", "when", "where",
    "which", "who", "why", "will", "with", "would", "you", "your",
})

_TOKEN_RE = re.compile(r"[a-z0-9]+")


def tokenize(text):
    """Lowercase alphanumeric tokens with common English stop words removed."""
    return [
        token for token in _TOKEN_RE.findall((text or "").lower())
        if token not in STOP_WORDS and len(token) > 1
    ]


def retrieve(chunks, query, top_k=5, k1=1.5, b=0.75):
    """Rank chunk dicts using BM25 and return up to ``top_k`` chunks."""
    if not chunks or top_k <= 0:
        return []

    query_tokens = tokenize(query)
    if not query_tokens:
        ordered = sorted(chunks, key=lambda item: (item.get("page", 0), item.get("index", 0)))
        return ordered[:top_k]

    doc_tokens = [tokenize(chunk.get("text", "")) for chunk in chunks]
    num_docs = len(chunks)
    doc_lengths = [len(tokens) for tokens in doc_tokens]
    avg_len = (sum(doc_lengths) / num_docs) if num_docs else 0.0

    # Document frequency for unique query terms only.
    unique_query = set(query_tokens)
    df = {}
    tfs = []
    for tokens in doc_tokens:
        counts = {}
        for token in tokens:
            if token in unique_query:
                counts[token] = counts.get(token, 0) + 1
        tfs.append(counts)
        for token in counts:
            df[token] = df.get(token, 0) + 1

    scored = []
    for idx, chunk in enumerate(chunks):
        score = 0.0
        dl = doc_lengths[idx]
        denom_norm = k1 * (1.0 - b + b * (dl / avg_len)) if avg_len > 0 else k1
        counts = tfs[idx]
        for token in query_tokens:
            tf = counts.get(token, 0)
            if tf == 0:
                continue
            doc_freq = df.get(token, 0)
            idf = math.log(((num_docs - doc_freq + 0.5) / (doc_freq + 0.5)) + 1.0)
            score += idf * ((tf * (k1 + 1.0)) / (tf + denom_norm))
        scored.append((score, chunk.get("page", 0), chunk.get("index", 0), idx, chunk))

    positive = [row for row in scored if row[0] > 0]
    if positive:
        positive.sort(key=lambda row: (-row[0], row[1], row[2]))
        return [row[4] for row in positive[:top_k]]

    ordered = sorted(chunks, key=lambda item: (item.get("page", 0), item.get("index", 0)))
    return ordered[:top_k]


def make_snippet(text, query="", max_len=260):
    """Extract a short snippet around the best matching query term."""
    clean = " ".join((text or "").split())
    if len(clean) <= max_len:
        return clean

    query_tokens = tokenize(query)
    lower = clean.lower()
    best_pos = -1
    for token in query_tokens:
        pos = lower.find(token)
        if pos >= 0:
            best_pos = pos
            break

    if best_pos < 0:
        return clean[:max_len].rstrip() + "…"

    start = max(0, best_pos - max_len // 3)
    if start > 0:
        space = clean.find(" ", start)
        if 0 < space < best_pos:
            start = space + 1
    end = min(len(clean), start + max_len)
    if end < len(clean):
        space = clean.rfind(" ", start + max_len // 2, end)
        if space > start:
            end = space
    snippet = clean[start:end].strip()
    if start > 0:
        snippet = "…" + snippet
    if end < len(clean):
        snippet = snippet + "…"
    return snippet
