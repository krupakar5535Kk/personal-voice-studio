"""Paragraph- and sentence-aware text chunking for English, Telugu, and mixed scripts."""

from __future__ import annotations

import re


_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?।])\s+")


def _split_long_sentence(sentence: str, max_chars: int) -> list[str]:
    """Split an oversized sentence on clause punctuation or word boundaries without breaking words."""
    if len(sentence) <= max_chars:
        return [sentence]

    parts: list[str] = []
    clause_pieces = re.split(r"(?<=[,;:])\s+", sentence)
    current = ""
    for piece in clause_pieces:
        if not piece:
            continue
        if len(piece) > max_chars:
            if current:
                parts.append(current.strip())
                current = ""
            words = piece.split()
            buf = ""
            for word in words:
                if len(word) > max_chars:
                    if buf:
                        parts.append(buf.strip())
                        buf = ""
                    for i in range(0, len(word), max_chars):
                        parts.append(word[i : i + max_chars])
                elif not buf:
                    buf = word
                elif len(buf) + 1 + len(word) <= max_chars:
                    buf = f"{buf} {word}"
                else:
                    parts.append(buf.strip())
                    buf = word
            if buf:
                parts.append(buf.strip())
        elif not current:
            current = piece
        elif len(current) + 1 + len(piece) <= max_chars:
            current = f"{current} {piece}"
        else:
            parts.append(current.strip())
            current = piece

    if current:
        parts.append(current.strip())
    return parts


def chunk_script_text(text: str, max_chars: int = 2000) -> list[str]:
    """Split long-form text into ordered, paragraph- and sentence-aware chunks."""
    if max_chars < 300 or max_chars > 2000:
        raise ValueError("chunk_max_chars must be between 300 and 2000")

    cleaned = (text or "").strip()
    if not cleaned:
        raise ValueError("Script text cannot be empty")

    paragraphs = [p.strip() for p in re.split(r"\n\s*\n+", cleaned) if p.strip()]
    chunks: list[str] = []

    for para in paragraphs:
        single_line_para = re.sub(r"\s+", " ", para).strip()
        sentences = [s.strip() for s in _SENTENCE_SPLIT_RE.split(single_line_para) if s.strip()]
        current = ""
        for sentence in sentences:
            if len(sentence) > max_chars:
                if current:
                    chunks.append(current.strip())
                    current = ""
                chunks.extend(_split_long_sentence(sentence, max_chars))
                continue

            if not current:
                current = sentence
            elif len(current) + 1 + len(sentence) <= max_chars:
                current = f"{current} {sentence}"
            else:
                chunks.append(current.strip())
                current = sentence

        if current:
            chunks.append(current.strip())

    return chunks
