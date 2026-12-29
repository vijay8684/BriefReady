import "server-only";
import type {
  RequirementClassification,
  SemanticSupportCheck,
  SemanticSupportStatus,
  SourceSpan,
} from "@/types";
import { generateStructuredJson } from "@/server/ai/gemini-client";
import {
  SEMANTIC_VERIFICATION_JSON_SCHEMA,
  SEMANTIC_VERIFICATION_SYSTEM_INSTRUCTION,
  buildSemanticVerificationPrompt,
  type SemanticCheckCandidate,
} from "@/server/ai/prompts/brief-analysis";
import { validateRawSemanticVerification } from "@/server/validation/analysis-validator";

const STOP_WORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "into", "will", "must",
  "need", "needs", "want", "wants", "should", "have", "has", "are", "was",
  "were", "been", "being", "their", "they", "them", "our", "your", "can",
  "could", "would", "also", "about", "like", "site", "app", "system", "able",
  "users", "user", "client", "project", "page", "pages", "allow", "support",
  "include", "including", "based", "using", "make", "provide",
]);

const HEDGE_PATTERNS = [
  /\bmaybe\b/i,
  /\bperhaps\b/i,
  /\bpossibly\b/i,
  /\bsome kind of\b/i,
  /\bsort of\b/i,
  /\blater\b/i,
  /\bflexible\b/i,
  /\bprobably\b/i,
  /\btbd\b/i,
  /\bto be decided\b/i,
  /\bmight\b/i,
  /\bpotentially\b/i,
  /\betc\.?\b/i,
  /\bstuff like\b/i,
  /\bmodest budget\b/i,
  /\bquick turnaround\b/i,
];

function extractContentTokens(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  return new Set(words);
}

function computeLexicalOverlap(statement: string, quote: string): number {
  const stmtTokens = extractContentTokens(statement);
  const quoteTokens = extractContentTokens(quote);
  if (stmtTokens.size === 0 || quoteTokens.size === 0) {
    return 0;
  }
  let shared = 0;
  for (const token of stmtTokens) {
    if (quoteTokens.has(token)) {
      shared++;
    } else {
      // Lightweight prefix check handles simple inflection ("book" <-> "booking")
      const stem = token.slice(0, 4);
      if (stem.length >= 4) {
        for (const qt of quoteTokens) {
          if (qt.startsWith(stem)) {
            shared += 0.7;
            break;
          }
        }
      }
    }
  }
  return shared / stmtTokens.size;
}

export function findHedgingPhrase(quote: string): string | null {
  for (const pattern of HEDGE_PATTERNS) {
    const match = quote.match(pattern);
    if (match) {
      return match[0];
    }
  }
  return null;
}

const STATUS_SEVERITY: Record<SemanticSupportStatus, number> = {
  unsupported: 0,
  partial: 1,
  supported: 2,
};

function stricterStatus(
  a: SemanticSupportStatus,
  b: SemanticSupportStatus
): SemanticSupportStatus {
  return STATUS_SEVERITY[a] <= STATUS_SEVERITY[b] ? a : b;
}

export interface SemanticVerificationInputItem {
  tempId: string;
  statement: string;
  classification: RequirementClassification;
  sourceSpan: SourceSpan;
}

/**
 * Deterministic semantic-support guardrail. Evaluates lexical grounding and
 * hedging language independently of whether the quote string exists verbatim.
 */
export function evaluateHeuristicSemanticSupport(
  item: SemanticVerificationInputItem
): SemanticSupportCheck {
  if (!item.sourceSpan.verified) {
    return {
      status: "unsupported",
      confidence: "high",
      rationale: "Supporting quotation could not be matched inside the original request.",
      checkedBy: "heuristic_fallback",
    };
  }

  const hedge = findHedgingPhrase(item.sourceSpan.quote);
  const overlap = computeLexicalOverlap(item.statement, item.sourceSpan.quote);

  if (overlap < 0.2) {
    return {
      status: "unsupported",
      confidence: "medium",
      rationale:
        "Very low concept overlap between the proposed requirement and its quoted excerpt.",
      checkedBy: "heuristic_fallback",
    };
  }

  if (hedge) {
    return {
      status: "partial",
      confidence: "high",
      rationale: `Quotation contains tentative or vague language ("${hedge}") that leaves scope details open.`,
      checkedBy: "heuristic_fallback",
    };
  }

  if (overlap < 0.45) {
    return {
      status: "partial",
      confidence: "medium",
      rationale:
        "Quotation partially covers the statement; some details may be inferred.",
      checkedBy: "heuristic_fallback",
    };
  }

  return {
    status: "supported",
    confidence: overlap >= 0.65 ? "high" : "medium",
    rationale: "Quotation shows strong direct overlap with the requirement statement.",
    checkedBy: "heuristic_fallback",
  };
}

export interface SemanticVerificationBatchResult {
  results: Map<string, SemanticSupportCheck>;
  mode: "gemini" | "heuristic";
  warning?: string;
}

export type SemanticAuditRunner = (
  originalRequest: string,
  candidates: SemanticCheckCandidate[]
) => Promise<Map<string, { status: SemanticSupportStatus; confidence: "high" | "medium" | "low"; rationale: string }>>;

async function defaultGeminiSemanticAudit(
  originalRequest: string,
  candidates: SemanticCheckCandidate[]
) {
  const response = await generateStructuredJson({
    systemInstruction: SEMANTIC_VERIFICATION_SYSTEM_INSTRUCTION,
    input: buildSemanticVerificationPrompt(originalRequest, candidates),
    schema: SEMANTIC_VERIFICATION_JSON_SCHEMA,
    temperature: 0,
  });

  const validated = validateRawSemanticVerification(response.text);
  const map = new Map<
    string,
    { status: SemanticSupportStatus; confidence: "high" | "medium" | "low"; rationale: string }
  >();
  for (const check of validated.checks) {
    map.set(check.tempId, {
      status: check.status,
      confidence: check.confidence,
      rationale: check.rationale,
    });
  }
  return map;
}

/**
 * Separately verifies whether each extracted quote semantically supports its
 * requirement statement by combining an independent Gemini audit pass with
 * deterministic heuristic guardrails. Always takes the stricter verdict so
 * uncertain or hedged items cannot be falsely labeled "supported".
 */
export async function verifySemanticSupportBatch(
  originalRequest: string,
  items: SemanticVerificationInputItem[],
  auditRunner: SemanticAuditRunner = defaultGeminiSemanticAudit
): Promise<SemanticVerificationBatchResult> {
  const results = new Map<string, SemanticSupportCheck>();
  if (items.length === 0) {
    return { results, mode: "gemini" };
  }

  const verifiedItems = items.filter((item) => item.sourceSpan.verified);
  const heuristicMap = new Map<string, SemanticSupportCheck>();
  for (const item of items) {
    heuristicMap.set(item.tempId, evaluateHeuristicSemanticSupport(item));
  }

  if (verifiedItems.length === 0) {
    for (const [id, check] of heuristicMap) {
      results.set(id, check);
    }
    return { results, mode: "heuristic" };
  }

  let geminiChecks: Map<
    string,
    { status: SemanticSupportStatus; confidence: "high" | "medium" | "low"; rationale: string }
  > | null = null;
  let warning: string | undefined;

  try {
    const candidates: SemanticCheckCandidate[] = verifiedItems.map((item) => ({
      tempId: item.tempId,
      statement: item.statement,
      classification: item.classification,
      quote: item.sourceSpan.quote,
      quoteVerifiedInSource: item.sourceSpan.verified,
    }));
    geminiChecks = await auditRunner(originalRequest, candidates);
  } catch {
    warning =
      "Secondary semantic-audit call was unavailable; conservative heuristic checks were applied instead.";
  }

  for (const item of items) {
    const heuristic = heuristicMap.get(item.tempId)!;
    const modelCheck = geminiChecks?.get(item.tempId);

    if (!item.sourceSpan.verified || !modelCheck) {
      results.set(item.tempId, heuristic);
      continue;
    }

    const combinedStatus = stricterStatus(modelCheck.status, heuristic.status);
    const chosenRationale =
      STATUS_SEVERITY[heuristic.status] < STATUS_SEVERITY[modelCheck.status]
        ? heuristic.rationale
        : modelCheck.rationale;

    results.set(item.tempId, {
      status: combinedStatus,
      confidence:
        combinedStatus === modelCheck.status ? modelCheck.confidence : heuristic.confidence,
      rationale: chosenRationale,
      checkedBy: "gemini_and_heuristic",
    });
  }

  return {
    results,
    mode: geminiChecks ? "gemini" : "heuristic",
    warning,
  };
}
