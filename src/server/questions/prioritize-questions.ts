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

/**
 * Normalizes, deduplicates, scores, and sorts client questions in descending
 * order of decision-support priority.
 */
export function prioritizeAndDeduplicateQuestions(
  rawQuestions: RawGeminiQuestion[],
  tempIdMap: Map<string, string>
): ClientQuestionItem[] {
  const candidates = rawQuestions
    .map((q) => {
      const question = ensureQuestionMark(q.question);
      const score = calculateQuestionPriorityScore({
        impact: q.impact,
        uncertainty: q.uncertainty,
        blocking: q.blocking,
        relatedType: q.relatedType,
      });
      const relatedIds = q.relatedTempIds
        .map((id) => tempIdMap.get(id))
        .filter((id): id is string => Boolean(id));

      return {
        question,
        rationale: q.rationale.trim(),
        relatedType: q.relatedType,
        relatedIds,
        priority: scoreToPriorityLevel(score),
        priorityScore: score,
        blocking: q.blocking,
        impact: q.impact,
        uncertainty: q.uncertainty,
        normalized: normalizeQuestion(question),
        tokens: tokenizeQuestion(question),
      };
    })
    .filter((item) => item.question.length >= 8)
    .sort((a, b) => b.priorityScore - a.priorityScore);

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

  return kept.map((item, idx) => ({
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
}
