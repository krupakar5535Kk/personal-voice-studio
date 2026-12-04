/**
 * Formatting, text analysis, and Unicode-safe helpers for Personal Voice Studio.
 */

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return "0:00";
  }
  const totalSec = Math.floor(seconds);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function formatExactSeconds(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return "—";
  }
  return `${seconds.toFixed(1)}s`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, idx)).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export interface TextMetrics {
  characters: number;
  words: number;
  lines: number;
  estimatedSegments: number;
  hasTeluguScript: boolean;
  hasLatinScript: boolean;
}

export type DetectedScriptMode = "te" | "en" | "mixed" | "uncertain" | "unsupported";

export interface ScriptLanguageDetection {
  mode: DetectedScriptMode;
  recommendedTtsLanguage: "te" | "en" | null;
  teluguLetters: number;
  latinLetters: number;
  teluguWords: number;
  latinWords: number;
  unsupportedScripts: string[];
}

const UNSUPPORTED_SCRIPT_CHECKS: Array<[string, RegExp]> = [
  ["Devanagari (Hindi/Marathi/Sanskrit)", /[\u0900-\u097F]/],
  ["Bengali/Assamese", /[\u0980-\u09FF]/],
  ["Gurmukhi (Punjabi)", /[\u0A00-\u0A7F]/],
  ["Gujarati", /[\u0A80-\u0AFF]/],
  ["Odia", /[\u0B00-\u0B7F]/],
  ["Tamil", /[\u0B80-\u0BFF]/],
  ["Kannada", /[\u0C80-\u0CFF]/],
  ["Malayalam", /[\u0D00-\u0D7F]/],
  ["Sinhala", /[\u0D80-\u0DFF]/],
  ["Arabic", /[\u0600-\u06FF]/],
  ["Cyrillic", /[\u0400-\u04FF]/],
  ["CJK", /[\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/],
];

export function detectScriptLanguage(text: string): ScriptLanguageDetection {
  const unsupportedScripts = UNSUPPORTED_SCRIPT_CHECKS.filter(([, re]) => re.test(text)).map(([name]) => name);
  const teluguMatches = text.match(/[\u0C00-\u0C7F]/g);
  const latinMatches = text.match(/[A-Za-z]/g);
  const teluguLetters = teluguMatches ? teluguMatches.length : 0;
  const latinLetters = latinMatches ? latinMatches.length : 0;

  const tokens = text.trim() ? text.trim().split(/\s+/) : [];
  let teluguWords = 0;
  let latinWords = 0;
  for (const tok of tokens) {
    const hasTe = /[\u0C00-\u0C7F]/.test(tok);
    const hasEn = /[A-Za-z]/.test(tok);
    if (hasTe) teluguWords += 1;
    else if (hasEn) latinWords += 1;
  }

  if (unsupportedScripts.length > 0) {
    return {
      mode: "unsupported",
      recommendedTtsLanguage: null,
      teluguLetters,
      latinLetters,
      teluguWords,
      latinWords,
      unsupportedScripts,
    };
  }
  if (teluguLetters === 0 && latinLetters === 0) {
    return {
      mode: "uncertain",
      recommendedTtsLanguage: null,
      teluguLetters,
      latinLetters,
      teluguWords,
      latinWords,
      unsupportedScripts,
    };
  }
  if (teluguLetters > 0 && latinLetters === 0) {
    return {
      mode: "te",
      recommendedTtsLanguage: "te",
      teluguLetters,
      latinLetters,
      teluguWords,
      latinWords,
      unsupportedScripts,
    };
  }
  if (latinLetters > 0 && teluguLetters === 0) {
    return {
      mode: "en",
      recommendedTtsLanguage: "en",
      teluguLetters,
      latinLetters,
      teluguWords,
      latinWords,
      unsupportedScripts,
    };
  }

  const primary: "te" | "en" = teluguWords >= latinWords || teluguLetters >= latinLetters ? "te" : "en";
  return {
    mode: "mixed",
    recommendedTtsLanguage: primary,
    teluguLetters,
    latinLetters,
    teluguWords,
    latinWords,
    unsupportedScripts,
  };
}

export type TtsLanguageResolution =
  | {
      ok: true;
      resolvedLanguage: "en" | "te";
      scriptLanguage: "en" | "te" | "mixed";
      detection: ScriptLanguageDetection;
    }
  | {
      ok: false;
      error: string;
      detection: ScriptLanguageDetection;
    };

export function validateTtsLanguageInput(
  text: string,
  mode: "auto" | "en" | "te",
): TtsLanguageResolution {
  const detection = detectScriptLanguage(text);
  if (!text.trim()) {
    return {
      ok: false,
      error: "Enter or paste your script text before generating.",
      detection,
    };
  }
  if (detection.mode === "unsupported") {
    return {
      ok: false,
      error: `Unsupported script detected (${detection.unsupportedScripts.join(", ")}). Personal Voice Studio supports Telugu, English, and mixed Telugu-English text only.`,
      detection,
    };
  }
  if (detection.mode === "uncertain") {
    return {
      ok: false,
      error:
        "Language detection is uncertain because the text contains no Telugu or English words (only numbers or symbols). Write Telugu/English words before generating.",
      detection,
    };
  }

  const resolvedLanguage =
    mode === "auto" ? detection.recommendedTtsLanguage || "en" : mode;
  const scriptLanguage: "en" | "te" | "mixed" =
    detection.mode === "mixed" ? "mixed" : resolvedLanguage;

  return {
    ok: true,
    resolvedLanguage,
    scriptLanguage,
    detection,
  };
}

/**
 * Counts Unicode-aware characters, words, lines, and estimated segments
 * mirroring Stage 8 backend chunk max chars (`300..2000`, default `2000`).
 */
export function analyzeScriptText(text: string, chunkMaxChars = 2000): TextMetrics {
  const trimmed = text.trim();
  const characters = Array.from(text).length;
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const lines = text ? text.split(/\r?\n/).length : 0;
  const effectiveLen = Array.from(trimmed).length;
  const safeChunk = Math.max(300, Math.min(2000, chunkMaxChars || 2000));
  const estimatedSegments = effectiveLen > 0 ? Math.max(1, Math.ceil(effectiveLen / Math.max(1, safeChunk * 0.85))) : 0;
  const hasTeluguScript = /[\u0C00-\u0C7F]/.test(text);
  const hasLatinScript = /[A-Za-z]/.test(text);

  return {
    characters,
    words,
    lines,
    estimatedSegments,
    hasTeluguScript,
    hasLatinScript,
  };
}

export function isTerminalJobStatus(status: string): boolean {
  return status === "completed" || status === "failed" || status === "partial_failed" || status === "cancelled";
}

export function languageLabel(code: string): string {
  if (code === "en") return "English (en)";
  if (code === "te") return "Telugu (te)";
  if (code === "mixed") return "Mixed EN + TE";
  return code;
}

export function shortHash(sha256: string | null | undefined, length = 10): string {
  if (!sha256) return "—";
  return sha256.slice(0, length);
}
