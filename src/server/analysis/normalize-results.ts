import "server-only";
import type {
  BriefAnalysisResult,
  ContradictionItem,
  DeliverableItem,
  MissingDecisionItem,
  RequirementItem,
} from "@/types";
import type { RawGeminiAnalysis } from "@/lib/schemas/analysis";
import { verifyQuotation } from "@/server/evidence/verify-quotation";
import {
  verifySemanticSupportBatch,
  type SemanticAuditRunner,
} from "@/server/evidence/verify-semantic-support";
import { prioritizeAndDeduplicateQuestions } from "@/server/questions/prioritize-questions";
import { createId } from "@/lib/utils/id";

export interface NormalizeOptions {
  originalRequest: string;
  raw: RawGeminiAnalysis;
  modelUsed: string;
  semanticAuditRunner?: SemanticAuditRunner;
}

/**
 * Transforms validated raw Gemini output into a verified BriefAnalysisResult:
 * 1. Verifies exact quotations and source ranges in the original request.
 * 2. Runs separate semantic-support verification on every requirement.
 * 3. Downgrades any "confirmed" requirement lacking verified or strong semantic
 *    support into "unclear" with an explicit reason.
 * 4. Preserves both sides of contradictions with verified source spans.
 * 5. Keeps missing decisions free of fabricated quotations.
 * 6. Deduplicates and prioritises client questions via transparent heuristics.
 */
export async function normalizeAnalysisResults(
  options: NormalizeOptions
): Promise<BriefAnalysisResult> {
  const { originalRequest, raw, modelUsed, semanticAuditRunner } = options;
  const warnings: string[] = [];
  const tempIdMap = new Map<string, string>();

  // Step 1: Deterministic quotation verification for every atomic requirement
  const reqWithSpans = raw.requirements.map((req, idx) => {
    const stableId = `req_${idx + 1}`;
    tempIdMap.set(req.tempId, stableId);
    const sourceSpan = verifyQuotation(originalRequest, req.quote);
    return {
      raw: req,
      stableId,
      sourceSpan,
    };
  });

  // Step 2: Separate semantic-support verification pass
  const semanticBatch = await verifySemanticSupportBatch(
    originalRequest,
    reqWithSpans.map((entry) => ({
      tempId: entry.raw.tempId,
      statement: entry.raw.statement,
      classification: entry.raw.classification,
      sourceSpan: entry.sourceSpan,
    })),
    semanticAuditRunner
  );

  if (semanticBatch.warning) {
    warnings.push(semanticBatch.warning);
  }

  const confirmedRequirements: RequirementItem[] = [];
  const unclearRequirements: RequirementItem[] = [];
  let downgradedCount = 0;
  let unverifiedQuoteCount = 0;

  for (const entry of reqWithSpans) {
    const { raw: req, stableId, sourceSpan } = entry;
    const semanticSupport = semanticBatch.results.get(req.tempId) ?? {
      status: "partial" as const,
      confidence: "low" as const,
      rationale: "Semantic verification result was unavailable for this item.",
      checkedBy: "heuristic_fallback" as const,
    };

    if (!sourceSpan.verified) {
      unverifiedQuoteCount++;
    }

    let finalClassification = req.classification;
    let downgradeReason: string | undefined;

    if (req.classification === "confirmed") {
      if (!sourceSpan.verified) {
        finalClassification = "unclear";
        downgradeReason =
          "Downgraded from Confirmed because the supporting quotation could not be matched verbatim in the original request.";
      } else if (semanticSupport.status === "unsupported") {
        finalClassification = "unclear";
        downgradeReason = `Downgraded from Confirmed because the quote does not semantically support the statement: ${semanticSupport.rationale}`;
      } else if (semanticSupport.status === "partial") {
        finalClassification = "unclear";
        downgradeReason = `Downgraded from Confirmed because the supporting evidence is only partial: ${semanticSupport.rationale}`;
      }

      if (finalClassification !== req.classification) {
        downgradedCount++;
      }
    }

    const item: RequirementItem = {
      id: stableId,
      title: req.title.trim(),
      statement: req.statement.trim(),
      classification: finalClassification,
      originalClassification: req.classification,
      downgradeReason,
      category: req.category.trim() || "Scope",
      evidence: {
        quote: sourceSpan.quote,
        sourceSpan,
        semanticSupport,
      },
      clarificationNeeded:
        finalClassification === "unclear"
          ? req.clarificationNeeded?.trim() || downgradeReason
          : undefined,
    };

    if (finalClassification === "confirmed") {
      confirmedRequirements.push(item);
    } else {
      unclearRequirements.push(item);
    }
  }

  if (unverifiedQuoteCount > 0) {
    warnings.push(
      `${unverifiedQuoteCount} quotation${unverifiedQuoteCount === 1 ? "" : "s"} could not be matched exactly in the original request and ${unverifiedQuoteCount === 1 ? "was" : "were"} flagged for review.`
    );
  }

  if (downgradedCount > 0) {
    warnings.push(
      `${downgradedCount} requirement${downgradedCount === 1 ? "" : "s"} initially marked Confirmed ${downgradedCount === 1 ? "was" : "were"} downgraded to Unclear after evidence verification.`
    );
  }

  // Step 3: Missing decisions (no fabricated quotations allowed)
  const missingDecisions: MissingDecisionItem[] = raw.missingDecisions.map(
    (item, idx) => {
      const stableId = `miss_${idx + 1}`;
      tempIdMap.set(item.tempId, stableId);
      return {
        id: stableId,
        topic: item.topic.trim(),
        description: item.description.trim(),
        whyItMatters: item.whyItMatters.trim(),
        impact: item.impact,
        category: item.category.trim() || "Scope",
      };
    }
  );

  // Step 4: Contradictions (preserve both conflicting original statements)
  const contradictions: ContradictionItem[] = raw.contradictions.map(
    (item, idx) => {
      const stableId = `con_${idx + 1}`;
      tempIdMap.set(item.tempId, stableId);
      const spanA = verifyQuotation(originalRequest, item.quoteA);
      const spanB = verifyQuotation(originalRequest, item.quoteB);
      return {
        id: stableId,
        topic: item.topic.trim(),
        explanation: item.explanation.trim(),
        statementA: { quote: spanA.quote, sourceSpan: spanA },
        statementB: { quote: spanB.quote, sourceSpan: spanB },
      };
    }
  );

  // Step 5: Deliverables linked to verified requirement IDs
  const deliverables: DeliverableItem[] = raw.deliverables.map((item, idx) => {
    const linkedRequirementIds = item.linkedRequirementTempIds
      .map((tempId) => tempIdMap.get(tempId))
      .filter((id): id is string => Boolean(id));

    return {
      id: `del_${idx + 1}`,
      title: item.title.trim(),
      description: item.description.trim(),
      status: item.status,
      linkedRequirementIds,
      completed: false,
    };
  });

  // Step 6: Deduplicate and prioritise client questions
  const clientQuestions = prioritizeAndDeduplicateQuestions(
    raw.clientQuestions,
    tempIdMap
  );

  return {
    id: createId("brief"),
    analyzedAt: new Date().toISOString(),
    modelUsed,
    projectTitle: raw.projectTitle.trim(),
    summary: raw.summary.trim(),
    originalRequest,
    confirmedRequirements,
    unclearRequirements,
    missingDecisions,
    contradictions,
    deliverables,
    clientQuestions,
    metadata: {
      totalAtomicRequirements: reqWithSpans.length,
      downgradedCount,
      unverifiedQuoteCount,
      warnings,
      semanticCheckMode: semanticBatch.mode,
    },
  };
}
