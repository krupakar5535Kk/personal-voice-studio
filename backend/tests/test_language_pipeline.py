"""Regression tests for script validation, authoritative language propagation, and number expansion."""

from __future__ import annotations

import pytest

from backend.app.services.text_service import (
    expand_numbers_for_language,
    normalize_reference_transcript,
    prepare_tts_segment_text,
    validate_supported_tts_script,
)


def test_telugu_english_and_mixed_scripts_validate_cleanly() -> None:
    validate_supported_tts_script("నువ్వు ఎక్కడికి పోతున్నావు?", "te")
    validate_supported_tts_script("Hello Krupakar, the build passed.", "en")
    validate_supported_tts_script("హలో కృపాకర్, how are you? ఈరోజు మీటింగ్ బాగుంది.", "te")
    validate_supported_tts_script("Please review the report and పంపండి.", "en")


def test_explicit_language_remains_authoritative_for_number_expansion() -> None:
    te_num = expand_numbers_for_language("ఈరోజు 2026 లో 20,000 రూపాయలు 25.5 శాతం.", "te")
    assert "రెండు వేల ఇరవై ఆరు" in te_num
    assert "ఇరవై వేలు" in te_num
    assert "పాయింట్" in te_num
    assert not any("\u0900" <= ch <= "\u097F" for ch in te_num)

    en_num = expand_numbers_for_language("Today in 2026, pay 20,000 or 25.5 units.", "en")
    assert "two thousand and twenty six" in en_num
    assert "twenty thousand" in en_num
    assert "twenty five point five" in en_num

    # Telugu native digits must convert cleanly when language='te'
    native_te = expand_numbers_for_language("సంవత్సరం ౨౦౨౬.", "te")
    assert "రెండు వేల ఇరవై ఆరు" in native_te

    # Explicit 'en' on mixed/Telugu-containing text keeps English number expansion authoritative
    explicit_en_mixed = prepare_tts_segment_text("హలో 2026", "en")
    assert "two thousand and twenty six" in explicit_en_mixed


def test_unsupported_scripts_and_uncertain_digit_only_text_rejected() -> None:
    with pytest.raises(ValueError, match="Unsupported script detected"):
        validate_supported_tts_script("नमस्ते आप कैसे हैं", "te")

    with pytest.raises(ValueError, match="Unsupported script detected"):
        validate_supported_tts_script("வணக்கம் நண்பா", "en")

    with pytest.raises(ValueError, match="uncertain"):
        validate_supported_tts_script("2026 - 12345!", "te")

    with pytest.raises(ValueError, match="Unsupported TTS language"):
        validate_supported_tts_script("Hello", "hi")


def test_prepare_segment_pads_short_text_and_normalizes_oov_punctuation() -> None:
    short_te = prepare_tts_segment_text("సరే!", "te")
    assert len(short_te) >= 10
    assert short_te.startswith("సరే!")

    cleaned = prepare_tts_segment_text("హలో — ఎలా… ఉన్నావు?", "te", vocab=set("హలోఎలాఉన్నావు ,.?"))
    assert "—" not in cleaned
    assert "…" not in cleaned

    ref_clean = normalize_reference_transcript("Pay 30 days — ఒక మంత్.", "en")
    assert "thirty" in ref_clean
