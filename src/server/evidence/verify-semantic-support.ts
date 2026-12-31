import "server-only";
import type {
  RequirementClassification,
  SemanticCheckMode,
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

const NEGATION_PATTERNS = [
  /\bdo not\b/i,
  /\bdon['’]t\b/i,
  /\bdoes not\b/i,
  /\bdoesn['’]t\b/i,
  /\bdid not\b/i,
  /\bdidn['’]t\b/i,
  /\bwill not\b/i,
  /\bwon['’]t\b/i,
  /\bcannot\b/i,
  /\bcan['’]t\b/i,
  /\bshould not\b/i,
  /\bshouldn['’]t\b/i,
  /\bmust not\b/i,
  /\bnot want\b/i,
  /\bnot need\b/i,
  /\bnot include\b/i,
  /\bnot use\b/i,
  /\bnot support\b/i,
  /\bnever\b/i,
  /\bwithout\b/i,
  /\bexclude[sd]?\b/i,
  /\bexclusion\b/i,
  /\bout of scope\b/i,
  /\bnot supported\b/i,
  /\bnot offered\b/i,
  /\bnot included\b/i,
  /\bavoid\b/i,
  /\bno\s+(?:[a-z]+\s+){0,1}(?:payment|stripe|login|sso|portal|billing|app|integration|ads|tracking|email|sms)\b/i,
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

export function findNegationCue(text: string): string | null {
  for (const pattern of NEGATION_PATTERNS) {
    const match = text.match(pattern);
    if (match) {
      return match[0].trim();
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
 * Deterministic semantic-support guardrail.
 *
 * IMPORTANT: Heuristics may ONLY flag or downgrade questionable requirements
 * ("unsupported" or "partial"). They MUST NEVER independently approve a
 * requirement as semantically "supported".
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

  const quoteNegation = findNegationCue(item.sourceSpan.quote);
  const statementNegation = findNegationCue(item.statement);
  if (Boolean(quoteNegation) !== Boolean(statementNegation)) {
    const cue = quoteNegation ?? statementNegation ?? "negation";
    return {
      status: "unsupported",
      confidence: "high",
      rationale: `Potential negation mismatch ("${cue}") between the supporting quotation and the requirement statement.`,
      checkedBy: "heuristic_fallback",
    };
  }

  const hedge = findHedgingPhrase(item.sourceSpan.quote);
  const overlap = computeLexicalOverlap(item.statement, item.sourceSpan.quote);

  if (overlap < 0.2) {
    // Low lexical overlap alone is NOT proof of semantic contradiction
    // (paraphrasing/synonyms can lower token overlap); keep as partial for review.
    return {
      status: "partial",
      confidence: "low",
      rationale:
        "Not independently verified; low wording overlap with the quoted excerpt requires manual review (not proof of contradiction).",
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

  // Never independently return "supported" from heuristics alone.
  return {
    status: "partial",
    confidence: "low",
    rationale:
      "Not independently verified; heuristic checks found no obvious conflict, so review is required before confirming.",
    checkedBy: "heuristic_fallback",
  };
}

export interface SemanticAuditEntry {
  status: SemanticSupportStatus;
  confidence: "high" | "medium" | "low";
  rationale: string;
}

export interface SemanticAuditValidationResult {
  validChecks: Map<string, SemanticAuditEntry>;
  missingIds: string[];
  duplicateIds: string[];
  unexpectedIds: string[];
}

/**
 * Validates that an independent semantic audit response contains unique,
 * expected candidate IDs and reports omissions, duplicates, and extras.
 */
export function validateSemanticAuditResponse(
  expectedIds: string[],
  rawChecks: Array<{ tempId: string } & SemanticAuditEntry>
): SemanticAuditValidationResult {
  const expectedSet = new Set(expectedIds);
  const seenIds = new Set<string>();
  const duplicateSet = new Set<string>();
  const unexpectedSet = new Set<string>();
  const validChecks = new Map<string, SemanticAuditEntry>();

  for (const check of rawChecks) {
    if (!expectedSet.has(check.tempId)) {
      unexpectedSet.add(check.tempId);
      continue;
    }
    if (seenIds.has(check.tempId)) {
      duplicateSet.add(check.tempId);
      validChecks.delete(check.tempId);
      continue;
    }
    seenIds.add(check.tempId);
    validChecks.set(check.tempId, {
      status: check.status,
      confidence: check.confidence,
      rationale: check.rationale,
    });
  }

  const missingIds = expectedIds.filter((id) => !validChecks.has(id));

  return {
    validChecks,
    missingIds,
    duplicateIds: Array.from(duplicateSet),
    unexpectedIds: Array.from(unexpectedSet),
  };
}

export interface SemanticVerificationBatchResult {
  results: Map<string, SemanticSupportCheck>;
  mode: SemanticCheckMode;
  warnings: string[];
}

export interface SemanticAuditRunnerOptions {
  timeoutMs?: number;
}

export type SemanticAuditRunner = (
  originalRequest: string,
  candidates: SemanticCheckCandidate[],
  options?: SemanticAuditRunnerOptions
) => Promise<Array<{ tempId: string } & SemanticAuditEntry>>;

async function defaultGeminiSemanticAudit(
  originalRequest: string,
  candidates: SemanticCheckCandidate[],
  options?: SemanticAuditRunnerOptions
): Promise<Array<{ tempId: string } & SemanticAuditEntry>> {
  const response = await generateStructuredJson({
    systemInstruction: SEMANTIC_VERIFICATION_SYSTEM_INSTRUCTION,
    input: buildSemanticVerificationPrompt(originalRequest, candidates),
    schema: SEMANTIC_VERIFICATION_JSON_SCHEMA,
    temperature: 0,
    timeoutMs: options?.timeoutMs,
    stage: "audit",
  });

  const validated = validateRawSemanticVerification(response.text);
  return validated.checks;
}

export interface VerifySemanticSupportOptions {
  auditRunner?: SemanticAuditRunner;
  timeoutMs?: number;
  skipAuditReason?: string;
}

/**
 * Separately verifies whether each extracted quote semantically supports its
 * requirement statement by combining an independent Gemini audit pass with
 * deterministic heuristic guardrails.
 *
 * Rules:
 * - Heuristics can downgrade/flag ("unsupported" or "partial"), never approve ("supported").
 * - Duplicate or unexpected audit IDs invalidate the offending checks/batch.
 * - Omitted candidates NEVER count as verified and remain Unclear pending review.
 */
export async function verifySemanticSupportBatch(
  originalRequest: string,
  items: SemanticVerificationInputItem[],
  optionsOrRunner: SemanticAuditRunner | VerifySemanticSupportOptions = {}
): Promise<SemanticVerificationBatchResult> {
  const options: VerifySemanticSupportOptions =
    typeof optionsOrRunner === "function"
      ? { auditRunner: optionsOrRunner }
      : optionsOrRunner;
  const auditRunner = options.auditRunner ?? defaultGeminiSemanticAudit;

  const results = new Map<string, SemanticSupportCheck>();
  const warnings: string[] = [];

  if (items.length === 0) {
    return { results, mode: "gemini", warnings };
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
    return { results, mode: "heuristic", warnings };
  }

  if (options.skipAuditReason) {
    for (const [id, check] of heuristicMap) {
      results.set(id, check);
    }
    warnings.push(options.skipAuditReason);
    return { results, mode: "heuristic", warnings };
  }

  let validatedAudit: SemanticAuditValidationResult | null = null;

  try {
    const candidates: SemanticCheckCandidate[] = verifiedItems.map((item) => ({
      tempId: item.tempId,
      statement: item.statement,
      classification: item.classification,
      quote: item.sourceSpan.quote,
      quoteVerifiedInSource: item.sourceSpan.verified,
    }));
    const rawChecks = await auditRunner(originalRequest, candidates, {
      timeoutMs: options.timeoutMs,
    });
    const expectedIds = verifiedItems.map((item) => item.tempId);
    validatedAudit = validateSemanticAuditResponse(expectedIds, rawChecks);

    if (validatedAudit.duplicateIds.length > 0) {
      warnings.push(
        `Semantic audit returned duplicate check IDs (${validatedAudit.duplicateIds.join(", ")}); affected requirements were downgraded pending review.`
      );
    }
    if (validatedAudit.unexpectedIds.length > 0) {
      warnings.push(
        `Semantic audit returned unexpected check IDs (${validatedAudit.unexpectedIds.join(", ")}); those entries were rejected.`
      );
    }
    if (validatedAudit.missingIds.length > 0) {
      warnings.push(
        `Semantic audit omitted ${validatedAudit.missingIds.length} requirement${validatedAudit.missingIds.length === 1 ? "" : "s"}; unverified items remain Unclear pending review.`
      );
    }
  } catch (err: unknown) {
    const category =
      err && typeof err === "object" && "category" in err
        ? String((err as { category?: unknown }).category)
        : "unknown";
    const reasonLabel =
      category === "timeout"
        ? "timed out"
        : category === "rate_limit" || category === "quota"
          ? "hit the Gemini API rate limit or quota"
          : category === "auth"
            ? "failed API authentication"
            : "was unavailable";
    warnings.push(
      `Independent semantic audit ${reasonLabel} (category: ${category}); potentially confirmed requirements are kept in Unclear and marked not independently verified.`
    );
  }

  for (const item of items) {
    const heuristic = heuristicMap.get(item.tempId)!;
    const modelCheck = validatedAudit?.validChecks.get(item.tempId);

    if (!item.sourceSpan.verified) {
      results.set(item.tempId, heuristic);
      continue;
    }

    if (!modelCheck) {
      const reason = validatedAudit
        ? "Independent semantic audit did not return a unique valid check for this requirement; downgraded pending review."
        : heuristic.rationale;
      results.set(item.tempId, {
        status: heuristic.status === "unsupported" ? "unsupported" : "partial",
        confidence: heuristic.status === "unsupported" ? heuristic.confidence : "low",
        rationale: heuristic.status === "unsupported" ? heuristic.rationale : reason,
        checkedBy: "heuristic_fallback",
      });
      continue;
    }

    // Heuristic ONLY overrides downward when it detects a concrete defect
    // (negation mismatch, hedging phrase, low overlap). A clean heuristic check
    // does NOT pull a valid independent Gemini "supported" verdict down.
    const heuristicDefect =
      heuristic.status === "unsupported" ||
      (heuristic.status === "partial" && heuristic.confidence !== "low");

    const combinedStatus = heuristicDefect
      ? stricterStatus(modelCheck.status, heuristic.status)
      : modelCheck.status;

    const chosenRationale =
      heuristicDefect &&
      STATUS_SEVERITY[heuristic.status] < STATUS_SEVERITY[modelCheck.status]
        ? heuristic.rationale
        : modelCheck.rationale;

    results.set(item.tempId, {
      status: combinedStatus,
      confidence:
        combinedStatus === modelCheck.status
          ? modelCheck.confidence
          : heuristic.confidence,
      rationale: chosenRationale,
      checkedBy: "gemini_and_heuristic",
    });
  }

  let mode: SemanticCheckMode;
  if (!validatedAudit || validatedAudit.validChecks.size === 0) {
    mode = "heuristic";
  } else if (
    validatedAudit.missingIds.length > 0 ||
    validatedAudit.duplicateIds.length > 0 ||
    validatedAudit.unexpectedIds.length > 0
  ) {
    mode = "partial";
  } else {
    mode = "gemini";
  }

  return { results, mode, warnings };
}
