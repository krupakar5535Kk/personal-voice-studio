"""Optional text cleanup plus mandatory pre-TTS script validation and language-aware normalization."""

from __future__ import annotations

import re
import string
from typing import Iterable

from indic_numtowords import num2words


TELUGU_DIGITS_TRANS = str.maketrans("౦౧౨౩౪౫౬౭౮౯", "0123456789")
PUNCT_TRANS = str.maketrans({"“": '"', "”": '"', "‘": "'", "’": "'", "\u00a0": " ", "।": "."})

_UNSUPPORTED_SCRIPT_RANGES: tuple[tuple[str, int, int], ...] = (
    ("Devanagari (Hindi/Marathi/Sanskrit)", 0x0900, 0x097F),
    ("Bengali/Assamese", 0x0980, 0x09FF),
    ("Gurmukhi (Punjabi)", 0x0A00, 0x0A7F),
    ("Gujarati", 0x0A80, 0x0AFF),
    ("Odia", 0x0B00, 0x0B7F),
    ("Tamil", 0x0B80, 0x0BFF),
    ("Kannada", 0x0C80, 0x0CFF),
    ("Malayalam", 0x0D00, 0x0D7F),
    ("Sinhala", 0x0D80, 0x0DFF),
    ("Arabic", 0x0600, 0x06FF),
    ("Cyrillic", 0x0400, 0x04FF),
    ("CJK Unified Ideographs", 0x4E00, 0x9FFF),
    ("Hiragana/Katakana", 0x3040, 0x30FF),
    ("Hangul", 0xAC00, 0xD7AF),
)

_BASIC_SAFE_CHARS = set(string.ascii_letters + string.digits + string.whitespace + ".,!?':;-\"()/&%+")


def find_unsupported_scripts(text: str) -> list[str]:
    """Return human-readable names of non-Telugu, non-Latin scripts found in `text`."""
    found: list[str] = []
    seen: set[str] = set()
    for ch in text:
        cp = ord(ch)
        if 0x0C00 <= cp <= 0x0C7F or cp < 128:
            continue
        for label, lo, hi in _UNSUPPORTED_SCRIPT_RANGES:
            if lo <= cp <= hi:
                if label not in seen:
                    seen.add(label)
                    found.append(label)
                break
    return found


def count_script_characters(text: str) -> tuple[int, int, int]:
    """Return `(telugu_chars, latin_letters, ascii_digits)` after normalizing Telugu numerals."""
    normalized = text.translate(TELUGU_DIGITS_TRANS)
    telugu_chars = sum(1 for ch in normalized if 0x0C00 <= ord(ch) <= 0x0C7F)
    latin_letters = sum(1 for ch in normalized if ("A" <= ch <= "Z") or ("a" <= ch <= "z"))
    digits = sum(1 for ch in normalized if "0" <= ch <= "9")
    return telugu_chars, latin_letters, digits


def validate_supported_tts_script(text: str, language: str) -> None:
    """
    Validate that `language` is explicitly 'en' or 'te' and that `text` contains speakable
    Telugu/English content without unsupported Indic/foreign scripts (e.g. Hindi or Tamil).
    """
    if language not in ("en", "te"):
        raise ValueError(f"Unsupported TTS language '{language}'. Explicitly select 'en' or 'te'.")

    cleaned = (text or "").strip()
    if not cleaned:
        raise ValueError("Script text cannot be empty.")

    unsupported = find_unsupported_scripts(cleaned)
    if unsupported:
        scripts_str = ", ".join(unsupported)
        raise ValueError(
            f"Unsupported script detected ({scripts_str}). Personal Voice Studio supports Telugu, English, "
            "and mixed Telugu-English text only, and refuses to silently synthesize in another language."
        )

    telugu_chars, latin_letters, _ = count_script_characters(cleaned)
    if telugu_chars == 0 and latin_letters == 0:
        raise ValueError(
            "Language detection is uncertain because the text contains no Telugu or English words "
            "(only numbers or symbols). Spell out words or write Telugu/English text before generating."
        )


def _spell_digits(digits: str, language: str) -> str:
    return " ".join(num2words(int(d), lang=language).replace(",", "").strip() for d in digits)


def _safe_num2words(number: int, raw: str, language: str) -> str:
    # Extremely long digit runs (IDs, phone numbers, etc.) read naturally digit-by-digit
    if len(raw) > 9 or number > 999_999_999:
        return _spell_digits(raw, language)
    word = num2words(number, lang=language)
    return word.replace(",", "").strip()


def expand_numbers_for_language(text: str, language: str) -> str:
    """
    Deterministically convert Telugu native digits, formatted integers (e.g. 20,000),
    and decimals (e.g. 25.5) into words strictly in `language` ('te' or 'en').
    """
    if language not in ("en", "te"):
        raise ValueError(f"Unsupported TTS language '{language}'.")

    normalized = text.translate(TELUGU_DIGITS_TRANS)
    # Remove grouping commas inside numbers (e.g. 20,000 -> 20000, 1,00,000 -> 100000)
    normalized = re.sub(r"(?<=\d),(?=\d{2,3}\b)", "", normalized)

    point_word = "పాయింట్" if language == "te" else "point"

    def _replace_decimal(match: re.Match[str]) -> str:
        whole_raw, frac_raw = match.group(1), match.group(2)
        whole_words = _safe_num2words(int(whole_raw), whole_raw, language)
        frac_words = _spell_digits(frac_raw, language)
        return f"{whole_words} {point_word} {frac_words}"

    normalized = re.sub(r"\b(\d+)\.(\d+)\b", _replace_decimal, normalized)

    def _replace_int(match: re.Match[str]) -> str:
        raw = match.group(0)
        return _safe_num2words(int(raw), raw, language)

    return re.sub(r"\d+", _replace_int, normalized)


def prepare_tts_segment_text(
    text: str,
    language: str,
    vocab: Iterable[str] | None = None,
) -> str:
    """
    Validate, normalize punctuation, expand numbers strictly in `language`,
    strip OOV characters that SPRING_F5 would collapse to space index 0,
    and protect ultra-short strings (<10 chars) from utils_infer's local_speed=0.3 trap.
    """
    validate_supported_tts_script(text, language)

    cleaned = (text or "").replace("\r\n", "\n").replace("\r", "\n").translate(PUNCT_TRANS)
    cleaned = cleaned.replace("—", ", ").replace("–", ", ").replace("…", ".")
    cleaned = expand_numbers_for_language(cleaned, language)
    cleaned = re.sub(r"[ \t\n]+", " ", cleaned)
    cleaned = re.sub(r"\s+([,.!?;:])", r"\1", cleaned).strip()

    if vocab is not None:
        vocab_set = set(vocab)
        cleaned = "".join(ch for ch in cleaned if ch in vocab_set)
        cleaned = re.sub(r"[ \t]+", " ", cleaned).strip()

    if not cleaned:
        raise ValueError("Prepared text is empty after validation.")

    # Guard against SPRING_F5 utils_infer.py:501 local_speed=0.3 slow-down on <10 char segments
    if len(cleaned) < 10:
        if cleaned[-1] not in ".!?":
            cleaned += "."
        cleaned = cleaned.ljust(10)

    return cleaned


def normalize_reference_transcript(
    text: str,
    language: str,
    vocab: Iterable[str] | None = None,
) -> str:
    """Normalize a voice profile's reference transcript safely using its declared language."""
    if language not in ("en", "te"):
        language = "en"
    cleaned = (text or "").replace("\r\n", "\n").replace("\r", "\n").translate(PUNCT_TRANS)
    cleaned = cleaned.replace("—", ", ").replace("–", ", ").replace("…", ".")
    if any("0" <= ch <= "9" or "\u0C66" <= ch <= "\u0C6F" for ch in cleaned):
        cleaned = expand_numbers_for_language(cleaned, language)
    cleaned = re.sub(r"[ \t\n]+", " ", cleaned)
    cleaned = re.sub(r"\s+([,.!?;:])", r"\1", cleaned).strip()
    if vocab is not None:
        vocab_set = set(vocab)
        cleaned = "".join(ch for ch in cleaned if ch in vocab_set or ch in _BASIC_SAFE_CHARS)
        cleaned = re.sub(r"[ \t]+", " ", cleaned).strip()
    return cleaned


def clean_script_text(text: str, mode: str = "cleanup") -> tuple[str, str]:
    """
    Apply deterministic local text cleanup without calling paid external APIs.

    Modes:
    - 'cleanup': normalize smart quotes/dashes and redundant whitespace while preserving paragraphs.
    - 'natural_punctuation': ensure clean sentence spacing and terminal punctuation.
    """
    if mode not in ("cleanup", "natural_punctuation"):
        raise ValueError("Supported local modes: 'cleanup', 'natural_punctuation'")

    normalized = text.replace("\r\n", "\n").replace("\r", "\n")
    normalized = normalized.translate(PUNCT_TRANS)
    paragraphs = [re.sub(r"[ \t]+", " ", p).strip() for p in normalized.split("\n")]
    # Collapse 3+ blank lines to a single blank paragraph separator
    rebuilt: list[str] = []
    empty_seen = False
    for p in paragraphs:
        if not p:
            if not empty_seen and rebuilt:
                rebuilt.append("")
                empty_seen = True
        else:
            rebuilt.append(p)
            empty_seen = False

    result = "\n".join(rebuilt).strip()
    notes = "Normalized whitespace and quotes locally."

    if mode == "natural_punctuation" and result:
        result = re.sub(r"\s+([,.!?;:])", r"\1", result)
        if result[-1] not in ".!?।":
            result = result + "."
        notes = "Normalized whitespace, punctuation spacing, and terminal punctuation locally."

    return result, notes
