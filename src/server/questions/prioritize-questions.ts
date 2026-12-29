import type {
  ClientQuestionItem,
  ImpactLevel,
  PriorityLevel,
  UncertaintyLevel,
} from "@/types";
import type { RawGeminiQuestion } from "@/lib/schemas/analysis";

const IMPACT_WEIGHT: Record<ImpactLevel, number> = {
  high: 40,
  medium: 24,
  low: 10,
};

const UNCERTAINTY_WEIGHT: Record<UncertaintyLevel, number> = {
  high: 25,
  medium: 15,
  low: 6,
};

const RELATION_WEIGHT: Record<ClientQuestionItem["relatedType"], number> = {
  contradiction: 10,
  missing_decision: 4,
  unclear_requirement: 2,
};

const QUESTION_STOP_WORDS = new Set([
  "what", "which", "when", "where", "how", "would", "could", "should", "will",
  "does", "your", "you", "the", "for", "and", "that", "this", "with", "from",
  "need", "want", "like", "are", "have", "any", "please", "can", "into",
]);

function normalizeQuestion(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenizeQuestion(text: string): Set<string> {
  return new Set(
    normalizeQuestion(text)
      .split(" ")
      .filter((token) => token.length >= 3 && !QUESTION_STOP_WORDS.has(token))
  );
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Decision-support heuristic score (0–100) combining impact, uncertainty,
 * blocking status, and item type. Not a statistical probability or guarantee.
 */
export function calculateQuestionPriorityScore(input: {
  impact: ImpactLevel;
  uncertainty: UncertaintyLevel;
  blocking: boolean;
  relatedType: ClientQuestionItem["relatedType"];
}): number {
  const raw =
    IMPACT_WEIGHT[input.impact] +
    UNCERTAINTY_WEIGHT[input.uncertainty] +
    (input.blocking ? 25 : 0) +
    RELATION_WEIGHT[input.relatedType];
  return Math.min(100, Math.max(0, raw));
}

export function scoreToPriorityLevel(score: number): PriorityLevel {
  if (score >= 70) return "high";
  if (score >= 45) return "medium";
  return "low";
}

function ensureQuestionMark(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  return trimmed.endsWith("?") ? trimmed : `${trimmed}?`;
}

export interface QuestionReferenceMaps {
  unclearRequirementTempIdMap: Map<string, string>;
  missingDecisionTempIdMap: Map<string, string>;
  contradictionTempIdMap: Map<string, string>;
}

export interface PrioritizeQuestionsResult {
  questions: ClientQuestionItem[];
  warnings: string[];
  excludedCount: number;
}

function resolveMatchingMap(
  relatedType: ClientQuestionItem["relatedType"],
  maps: QuestionReferenceMaps
): Map<string, string> {
  switch (relatedType) {
    case "unclear_requirement":
      return maps.unclearRequirementTempIdMap;
    case "missing_decision":
      return maps.missingDecisionTempIdMap;
    case "contradiction":
      return maps.contradictionTempIdMap;
  }
}

/**
 * Validates question references strictly against matching item types, removes
 * duplicate/invalid IDs, excludes ungrounded questions with zero valid links,
 * deduplicates near-identical questions, and sorts by decision-support priority.
 */
export function prioritizeAndDeduplicateQuestions(
  rawQuestions: RawGeminiQuestion[],
  referenceMaps: QuestionReferenceMaps
): PrioritizeQuestionsResult {
  const warnings: string[] = [];
  let excludedCount = 0;
  let strippedRefCount = 0;

  const candidates: Array<{
    question: string;
    rationale: string;
    relatedType: ClientQuestionItem["relatedType"];
    relatedIds: string[];
    priority: PriorityLevel;
    priorityScore: number;
    blocking: boolean;
    impact: ImpactLevel;
    uncertainty: UncertaintyLevel;
    normalized: string;
    tokens: Set<string>;
  }> = [];

  for (const q of rawQuestions) {
    const question = ensureQuestionMark(q.question);
    if (question.length < 8) continue;

    const targetMap = resolveMatchingMap(q.relatedType, referenceMaps);
    const seenTempIds = new Set<string>();
    const validIds: string[] = [];

    for (const rawTempId of q.relatedTempIds) {
      const tempId = rawTempId.trim();
      if (!tempId || seenTempIds.has(tempId)) {
        strippedRefCount++;
        continue;
      }
      seenTempIds.add(tempId);

      const resolved = targetMap.get(tempId);
      if (!resolved) {
        strippedRefCount++;
        continue;
      }
      validIds.push(resolved);
    }

    if (validIds.length === 0) {
      excludedCount++;
      continue;
    }

    const score = calculateQuestionPriorityScore({
      impact: q.impact,
      uncertainty: q.uncertainty,
      blocking: q.blocking,
      relatedType: q.relatedType,
    });

    candidates.push({
      question,
      rationale: q.rationale.trim(),
      relatedType: q.relatedType,
      relatedIds: validIds,
      priority: scoreToPriorityLevel(score),
      priorityScore: score,
      blocking: q.blocking,
      impact: q.impact,
      uncertainty: q.uncertainty,
      normalized: normalizeQuestion(question),
      tokens: tokenizeQuestion(question),
    });
  }

  if (strippedRefCount > 0) {
    warnings.push(
      `Removed ${strippedRefCount} invalid, duplicate, or mismatched reference${strippedRefCount === 1 ? "" : "s"} from generated client questions.`
    );
  }
  if (excludedCount > 0) {
    warnings.push(
      `Excluded ${excludedCount} generated client question${excludedCount === 1 ? "" : "s"} lacking valid matching references.`
    );
  }

  candidates.sort((a, b) => b.priorityScore - a.priorityScore);

  const kept: typeof candidates = [];
  for (const candidate of candidates) {
    const isDuplicate = kept.some((existing) => {
      if (existing.normalized === candidate.normalized) return true;
      return jaccardSimilarity(existing.tokens, candidate.tokens) >= 0.65;
    });
    if (!isDuplicate) {
      kept.push(candidate);
    }
  }

  const questions = kept.map((item, idx) => ({
    id: `q_${idx + 1}`,
    question: item.question,
    rationale: item.rationale,
    relatedType: item.relatedType,
    relatedIds: item.relatedIds,
    priority: item.priority,
    priorityScore: item.priorityScore,
    blocking: item.blocking,
    impact: item.impact,
    uncertainty: item.uncertainty,
  }));

  return { questions, warnings, excludedCount };
}
