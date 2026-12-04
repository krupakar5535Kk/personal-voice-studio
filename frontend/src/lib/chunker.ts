/**
 * Paragraph- and sentence-aware text chunking & deterministic local cleanup.
 * Mirrors backend/app/services/chunker.py and backend/app/services/text_service.py.
 */

const SENTENCE_SPLIT_RE = /(?<=[.!?।])\s+/;
const CLAUSE_SPLIT_RE = /(?<=[,;:])\s+/;

function splitLongSentence(sentence: string, maxChars: number): string[] {
  if (sentence.length <= maxChars) {
    return [sentence];
  }

  const parts: string[] = [];
  const clausePieces = sentence.split(CLAUSE_SPLIT_RE);
  let current = "";

  for (const piece of clausePieces) {
    if (!piece) continue;
    if (piece.length > maxChars) {
      if (current) {
        parts.push(current.trim());
        current = "";
      }
      const words = piece.split(/\s+/).filter(Boolean);
      let buf = "";
      for (const word of words) {
        if (word.length > maxChars) {
          if (buf) {
            parts.push(buf.trim());
            buf = "";
          }
          for (let i = 0; i < word.length; i += maxChars) {
            parts.push(word.slice(i, i + maxChars));
          }
        } else if (!buf) {
          buf = word;
        } else if (buf.length + 1 + word.length <= maxChars) {
          buf = `${buf} ${word}`;
        } else {
          parts.push(buf.trim());
          buf = word;
        }
      }
      if (buf) {
        parts.push(buf.trim());
      }
    } else if (!current) {
      current = piece;
    } else if (current.length + 1 + piece.length <= maxChars) {
      current = `${current} ${piece}`;
    } else {
      parts.push(current.trim());
      current = piece;
    }
  }

  if (current) {
    parts.push(current.trim());
  }
  return parts;
}

export function chunkScriptText(text: string, maxChars = 2000): string[] {
  if (maxChars < 300 || maxChars > 2000) {
    throw new Error("chunk_max_chars must be between 300 and 2000");
  }

  const cleaned = (text || "").trim();
  if (!cleaned) {
    throw new Error("Script text cannot be empty");
  }

  const paragraphs = cleaned
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];

  for (const para of paragraphs) {
    const singleLinePara = para.replace(/\s+/g, " ").trim();
    const sentences = singleLinePara
      .split(SENTENCE_SPLIT_RE)
      .map((s) => s.trim())
      .filter(Boolean);

    let current = "";
    for (const sentence of sentences) {
      if (sentence.length > maxChars) {
        if (current) {
          chunks.push(current.trim());
          current = "";
        }
        chunks.push(...splitLongSentence(sentence, maxChars));
        continue;
      }

      if (!current) {
        current = sentence;
      } else if (current.length + 1 + sentence.length <= maxChars) {
        current = `${current} ${sentence}`;
      } else {
        chunks.push(current.trim());
        current = sentence;
      }
    }

    if (current) {
      chunks.push(current.trim());
    }
  }

  return chunks;
}

export function cleanScriptText(
  text: string,
  mode: "cleanup" | "natural_punctuation" = "cleanup",
): { cleaned_text: string; notes: string } {
  let normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  normalized = normalized
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\u00a0/g, " ");

  const paragraphs = normalized.split("\n").map((p) => p.replace(/[ \t]+/g, " ").trim());
  const rebuilt: string[] = [];
  let emptySeen = false;

  for (const p of paragraphs) {
    if (!p) {
      if (!emptySeen && rebuilt.length > 0) {
        rebuilt.push("");
        emptySeen = true;
      }
    } else {
      rebuilt.push(p);
      emptySeen = false;
    }
  }

  let result = rebuilt.join("\n").trim();
  let notes = "Normalized whitespace and quotes locally.";

  if (mode === "natural_punctuation" && result) {
    result = result.replace(/\s+([,.!?;:])/g, "$1");
    if (!".!?।".includes(result[result.length - 1])) {
      result += ".";
    }
    notes = "Normalized whitespace, punctuation spacing, and terminal punctuation locally.";
  }

  return { cleaned_text: result, notes };
}
