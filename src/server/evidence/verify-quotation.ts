import type { SourceSpan } from "@/types";

interface NormalizedTextMap {
  text: string;
  /** Maps each character index in `text` back to its index in the original string. */
  indexMap: number[];
}

const CHAR_REPLACEMENTS: Record<string, string> = {
  "\u2018": "'",
  "\u2019": "'",
  "\u201C": '"',
  "\u201D": '"',
  "\u2013": "-",
  "\u2014": "-",
  "\u00A0": " ",
};

function buildNormalizedMap(input: string): NormalizedTextMap {
  let out = "";
  const indexMap: number[] = [];
  let previousWasSpace = false;

  for (let i = 0; i < input.length; i++) {
    const rawChar = input[i] ?? "";
    const mappedChar = CHAR_REPLACEMENTS[rawChar] ?? rawChar;
    const isWhitespace = /\s/.test(mappedChar);

    if (isWhitespace) {
      if (out.length === 0 || previousWasSpace) {
        continue;
      }
      out += " ";
      indexMap.push(i);
      previousWasSpace = true;
    } else {
      out += mappedChar.toLowerCase();
      indexMap.push(i);
      previousWasSpace = false;
    }
  }

  if (out.endsWith(" ")) {
    out = out.slice(0, -1);
    indexMap.pop();
  }

  return { text: out, indexMap };
}

function stripOuterQuotes(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= 2) {
    const first = trimmed[0];
    const last = trimmed[trimmed.length - 1];
    if (
      (first === '"' && last === '"') ||
      (first === "'" && last === "'") ||
      (first === "\u201C" && last === "\u201D")
    ) {
      return trimmed.slice(1, -1).trim();
    }
  }
  return trimmed;
}

/**
 * Deterministic quotation verifier. Checks whether a proposed quote actually
 * exists inside the original client request and returns its exact source range.
 *
 * This module verifies textual provenance ONLY. Semantic entailment is checked
 * separately in verify-semantic-support.ts.
 */
export function verifyQuotation(
  originalRequest: string,
  candidateQuote: string
): SourceSpan {
  const cleanedQuote = stripOuterQuotes(candidateQuote);
  if (!cleanedQuote) {
    return {
      quote: candidateQuote.trim(),
      start: -1,
      end: -1,
      verified: false,
      matchType: "not_found",
    };
  }

  // Pass 1: exact substring match
  const exactIndex = originalRequest.indexOf(cleanedQuote);
  if (exactIndex !== -1) {
    return {
      quote: originalRequest.slice(exactIndex, exactIndex + cleanedQuote.length),
      start: exactIndex,
      end: exactIndex + cleanedQuote.length,
      verified: true,
      matchType: "exact",
    };
  }

  // Pass 2: whitespace/punctuation-normalized match preserving original char offsets
  const normalizedSource = buildNormalizedMap(originalRequest);
  const normalizedQuote = buildNormalizedMap(cleanedQuote).text;

  if (normalizedQuote.length > 0) {
    const normIndex = normalizedSource.text.indexOf(normalizedQuote);
    if (normIndex !== -1) {
      const start = normalizedSource.indexMap[normIndex] ?? 0;
      const lastNormIdx = normIndex + normalizedQuote.length - 1;
      const lastOrigCharIdx = normalizedSource.indexMap[lastNormIdx] ?? start;
      const end = Math.min(originalRequest.length, lastOrigCharIdx + 1);

      return {
        quote: originalRequest.slice(start, end),
        start,
        end,
        verified: true,
        matchType: "normalized",
      };
    }
  }

  return {
    quote: cleanedQuote,
    start: -1,
    end: -1,
    verified: false,
    matchType: "not_found",
  };
}
