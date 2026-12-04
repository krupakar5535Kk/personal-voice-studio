"""Context-aware Telugu text normalization and conversational prosody planner."""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

TELUGU_WH_WORDS = (
    "ఎక్కడికి",
    "ఎక్కడ",
    "ఎవరు",
    "ఏమి",
    "ఏంటి",
    "ఎందుకు",
    "ఎలా",
    "ఎప్పుడు",
    "ఎంత",
    "ఏది",
)


@dataclass(frozen=True)
class PlannedTurn:
    index: int
    text: str
    utterance_type: str
    speed: float
    cfg_strength: float
    pause_after_ms: int


def load_vocab_set(vocab_path: Path) -> set[str]:
    with vocab_path.open("r", encoding="utf-8") as fh:
        return {line[:-1] for line in fh}


def normalize_telugu_text(text: str, vocab: set[str] | None = None) -> str:
    """Normalize punctuation and strip OOV symbols that collapse to space (idx 0)."""
    cleaned = (text or "").replace("\r\n", "\n").replace("\r", "\n")
    cleaned = (
        cleaned.replace("“", '"')
        .replace("”", '"')
        .replace("‘", "'")
        .replace("’", "'")
        .replace("—", ", ")
        .replace("–", ", ")
        .replace("…", ".")
        .replace("।", ".")
        .replace("\u00a0", " ")
    )
    cleaned = re.sub(r"[ \t]+", " ", cleaned)
    cleaned = re.sub(r"\s+([,.!?])", r"\1", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned).strip()

    if vocab is not None:
        out_chars: list[str] = []
        for ch in cleaned:
            if ch == "\n" or ch in vocab:
                out_chars.append(ch)
        cleaned = "".join(out_chars)
    return cleaned


def classify_utterance(sentence: str) -> str:
    s = sentence.strip()
    if s.endswith("?"):
        if any(w in s for w in TELUGU_WH_WORDS):
            return "question_wh"
        return "question_yn"
    if s.endswith("!"):
        return "exclamation"
    return "statement_reply"


def plan_conversational_prosody(text: str, vocab: set[str] | None = None) -> list[PlannedTurn]:
    """Split conversational Telugu into turns with natural pacing and turn pauses."""
    normalized = normalize_telugu_text(text, vocab=vocab)
    raw_lines = [ln.strip() for ln in re.split(r"\n+|(?<=[.!?])\s+", normalized) if ln.strip()]

    turns: list[PlannedTurn] = []
    for idx, line in enumerate(raw_lines):
        # Guard against SPRING_F5 utils_infer.py:501 local_speed=0.3 trap for len < 10
        padded_line = line if len(line) >= 10 else f"{line} "
        if padded_line[-1] not in ".!?":
            padded_line = f"{padded_line}."

        utt_type = classify_utterance(padded_line)
        is_last = idx == len(raw_lines) - 1

        if utt_type in ("question_wh", "question_yn"):
            speed = 1.03
            cfg = 2.15
            pause_ms = 0 if is_last else 320
        elif utt_type == "exclamation":
            speed = 1.02
            cfg = 2.15
            pause_ms = 0 if is_last else 280
        else:
            speed = 0.97
            cfg = 2.15
            pause_ms = 0 if is_last else 380

        turns.append(
            PlannedTurn(
                index=idx,
                text=padded_line,
                utterance_type=utt_type,
                speed=speed,
                cfg_strength=cfg,
                pause_after_ms=pause_ms,
            )
        )
    return turns
