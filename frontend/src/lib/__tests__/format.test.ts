import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeScriptText,
  detectScriptLanguage,
  formatBytes,
  formatDuration,
  formatExactSeconds,
  isTerminalJobStatus,
  languageLabel,
  shortHash,
  validateTtsLanguageInput,
} from "../format.ts";

test("analyzeScriptText handles English, Telugu Unicode, and mixed scripts accurately", () => {
  const en = analyzeScriptText("Hello world.\nSecond sentence here.", 2000);
  assert.equal(en.words, 5);
  assert.equal(en.lines, 2);
  assert.equal(en.hasLatinScript, true);
  assert.equal(en.hasTeluguScript, false);
  assert.equal(en.estimatedSegments, 1);

  const longTe = "నమస్కారం అండి. ఈ రోజు మనం తెలుగు వాయిస్ క్లోనింగ్ పరీక్షిస్తున్నాము. ".repeat(10);
  assert.ok(analyzeScriptText(longTe, 300).estimatedSegments >= 2);
  assert.equal(analyzeScriptText(longTe, 1000).estimatedSegments, 1);
  assert.equal(analyzeScriptText(longTe, 2000).estimatedSegments, 1);

  const mixed = analyzeScriptText("Welcome to Personal Voice Studio. తెలుగు మరియు ఇంగ్లీష్ కలిసి పనిచేస్తాయి.", 1000);
  assert.equal(mixed.hasTeluguScript, true);
  assert.equal(mixed.hasLatinScript, true);
});

test("duration, bytes, status, and hash formatters handle edge cases safely", () => {
  assert.equal(formatDuration(0), "0:00");
  assert.equal(formatDuration(125.9), "2:05");
  assert.equal(formatDuration(3665), "1:01:05");
  assert.equal(formatDuration(null), "0:00");

  assert.equal(formatExactSeconds(12.345), "12.3s");
  assert.equal(formatExactSeconds(undefined), "—");

  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(1536), "1.5 KB");

  assert.equal(isTerminalJobStatus("queued"), false);
  assert.equal(isTerminalJobStatus("running"), false);
  assert.equal(isTerminalJobStatus("completed"), true);
  assert.equal(isTerminalJobStatus("partial_failed"), true);
  assert.equal(isTerminalJobStatus("failed"), true);
  assert.equal(isTerminalJobStatus("cancelled"), true);

  assert.equal(languageLabel("te"), "Telugu (te)");
  assert.equal(languageLabel("mixed"), "Mixed EN + TE");
  assert.equal(shortHash("abcdef1234567890", 8), "abcdef12");
});

test("detectScriptLanguage & validateTtsLanguageInput enforce explicit and safe auto language rules", () => {
  const te = validateTtsLanguageInput("నువ్వు ఎక్కడికి పోతున్నావు?", "auto");
  assert.equal(te.ok, true);
  if (te.ok) assert.equal(te.resolvedLanguage, "te");

  const en = validateTtsLanguageInput("Hello Krupakar, please check the deployment.", "auto");
  assert.equal(en.ok, true);
  if (en.ok) assert.equal(en.resolvedLanguage, "en");

  const teMixed = validateTtsLanguageInput("హలో కృపాకర్, how are you? ఈరోజు మీటింగ్ బాగుంది.", "auto");
  assert.equal(teMixed.ok, true);
  if (teMixed.ok) {
    assert.equal(teMixed.scriptLanguage, "mixed");
    assert.equal(teMixed.resolvedLanguage, "te");
  }

  const enMixed = validateTtsLanguageInput("Please check the weekly report and పంపండి.", "auto");
  assert.equal(enMixed.ok, true);
  if (enMixed.ok) {
    assert.equal(enMixed.scriptLanguage, "mixed");
    assert.equal(enMixed.resolvedLanguage, "en");
  }

  // Explicit override must remain authoritative
  const explicitEn = validateTtsLanguageInput("హలో 2026.", "en");
  assert.equal(explicitEn.ok, true);
  if (explicitEn.ok) assert.equal(explicitEn.resolvedLanguage, "en");

  const explicitTe = validateTtsLanguageInput("Hello 2026.", "te");
  assert.equal(explicitTe.ok, true);
  if (explicitTe.ok) assert.equal(explicitTe.resolvedLanguage, "te");

  // Uncertain digit/punctuation-only text must fail instead of falling back to English
  const uncertain = validateTtsLanguageInput("2026 / 12345!", "auto");
  assert.equal(uncertain.ok, false);
  assert.equal(detectScriptLanguage("2026!").mode, "uncertain");

  // Unsupported scripts (Devanagari/Hindi, Tamil) must be rejected cleanly
  const hindi = validateTtsLanguageInput("नमस्ते आप कैसे हैं", "auto");
  assert.equal(hindi.ok, false);
  const tamil = validateTtsLanguageInput("வணக்கம் நண்பா", "te");
  assert.equal(tamil.ok, false);
});
