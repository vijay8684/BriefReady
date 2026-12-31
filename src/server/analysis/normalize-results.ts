import "server-only";
import type {
  BriefAnalysisResult,
  ContradictionItem,
  DeliverableItem,
  DeliverableStatus,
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
import { assertUniqueTempIds } from "@/server/validation/analysis-validator";
import { createId } from "@/lib/utils/id";
import { inferRequirementKind } from "@/lib/utils/requirement-kind";

export interface NormalizeOptions {
  originalRequest: string;
  raw: RawGeminiAnalysis;
  modelUsed: string;
  semanticAuditRunner?: SemanticAuditRunner;
  auditTimeoutMs?: number;
  skipAuditReason?: string;
}

/**
 * Transforms validated raw Gemini output into a verified BriefAnalysisResult:
 * 1. Ensures global tempId uniqueness across all generated sections.
 * 2. Verifies exact quotations and source ranges in the original request.
 * 3. Runs separate semantic-support verification on every requirement.
 * 4. Downgrades any "confirmed" requirement lacking verified quote or valid
 *    independent semantic support into "unclear" with an explicit reason.
 * 5. Preserves both sides of contradictions with verified source spans.
 * 6. Keeps missing decisions free of fabricated quotations.
 * 7. Validates deliverable traceability (no unknown/duplicate links, no
 *    unlinked/unclear-linked "included" deliverables).
 * 8. Validates client question references strictly against matching item types.
 */
export async function normalizeAnalysisResults(
  options: NormalizeOptions
): Promise<BriefAnalysisResult> {
  const {
    originalRequest,
    raw,
    modelUsed,
    semanticAuditRunner,
    auditTimeoutMs,
    skipAuditReason,
  } = options;

  assertUniqueTempIds(raw);

  const warnings: string[] = [];
  const allRequirementTempIdMap = new Map<string, string>();
  const unclearRequirementTempIdMap = new Map<string, string>();
  const missingDecisionTempIdMap = new Map<string, string>();
  const contradictionTempIdMap = new Map<string, string>();

  // Step 1: Deterministic quotation verification for every atomic requirement
  const reqWithSpans = raw.requirements.map((req, idx) => {
    const stableId = `req_${idx + 1}`;
    allRequirementTempIdMap.set(req.tempId.trim(), stableId);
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
    {
      auditRunner: semanticAuditRunner,
      timeoutMs: auditTimeoutMs,
      skipAuditReason,
    }
  );

  warnings.push(...semanticBatch.warnings);

  const confirmedRequirements: RequirementItem[] = [];
  const unclearRequirements: RequirementItem[] = [];
  const requirementByStableId = new Map<string, RequirementItem>();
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
        downgradeReason = `Downgraded from Confirmed because the supporting evidence is not independently verified as full support: ${semanticSupport.rationale}`;
      }

      if (finalClassification !== req.classification) {
        downgradedCount++;
      }
    }

    const statement = req.statement.trim();
    const kind = inferRequirementKind({
      kind: req.kind,
      title: req.title.trim(),
      statement,
      category: req.category.trim() || "Scope",
    });
    const item: RequirementItem = {
      id: stableId,
      title: req.title.trim(),
      statement,
      originalStatement: statement,
      kind,
      classification: finalClassification,
      originalClassification: req.classification,
      downgradeReason,
      category: req.category.trim() || "Scope",
      evidence: {
        quote: sourceSpan.quote,
        sourceSpan,
        semanticSupport,
      },
      evidenceStale: false,
      clarificationNeeded:
        finalClassification === "unclear"
          ? req.clarificationNeeded?.trim() || downgradeReason
          : undefined,
    };

    requirementByStableId.set(stableId, item);

    if (finalClassification === "confirmed") {
      confirmedRequirements.push(item);
    } else {
      unclearRequirements.push(item);
      unclearRequirementTempIdMap.set(req.tempId.trim(), stableId);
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
      missingDecisionTempIdMap.set(item.tempId.trim(), stableId);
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
      contradictionTempIdMap.set(item.tempId.trim(), stableId);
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

  // Step 5: Deliverables traceability validation
  let invalidDeliverableLinkCount = 0;
  let adjustedDeliverableStatusCount = 0;

  const deliverables: DeliverableItem[] = raw.deliverables.map((item, idx) => {
    const seenTempIds = new Set<string>();
    const linkedRequirementIds: string[] = [];

    for (const rawTempId of item.linkedRequirementTempIds) {
      const tempId = rawTempId.trim();
      if (!tempId || seenTempIds.has(tempId)) {
        invalidDeliverableLinkCount++;
        continue;
      }
      seenTempIds.add(tempId);

      const resolvedId = allRequirementTempIdMap.get(tempId);
      if (!resolvedId) {
        invalidDeliverableLinkCount++;
        continue;
      }
      linkedRequirementIds.push(resolvedId);
    }

    let status: DeliverableStatus = item.status;
    let traceabilityNote: string | undefined;

    const allLinkedConfirmedAndVerified =
      linkedRequirementIds.length > 0 &&
      linkedRequirementIds.every((reqId) => {
        const req = requirementByStableId.get(reqId);
        return Boolean(
          req &&
            req.classification === "confirmed" &&
            !req.evidenceStale &&
            req.evidence.sourceSpan.verified &&
            req.evidence.semanticSupport.status === "supported"
        );
      });

    if (item.status === "included") {
      if (linkedRequirementIds.length === 0) {
        status = "conditional";
        traceabilityNote =
          "Changed to Conditional because no valid extracted requirements were linked.";
        adjustedDeliverableStatusCount++;
      } else if (!allLinkedConfirmedAndVerified) {
        status = "conditional";
        traceabilityNote =
          "Changed to Conditional because one or more linked requirements are unclear or lack verified supporting evidence.";
        adjustedDeliverableStatusCount++;
      }
    }

    return {
      id: `del_${idx + 1}`,
      title: item.title.trim(),
      description: item.description.trim(),
      status,
      originalStatus: status !== item.status ? item.status : undefined,
      traceabilityNote,
      linkedRequirementIds,
      completed: false,
    };
  });

  if (invalidDeliverableLinkCount > 0) {
    warnings.push(
      `Removed ${invalidDeliverableLinkCount} duplicate or unknown requirement link${invalidDeliverableLinkCount === 1 ? "" : "s"} from generated deliverables.`
    );
  }

  if (adjustedDeliverableStatusCount > 0) {
    warnings.push(
      `${adjustedDeliverableStatusCount} deliverable${adjustedDeliverableStatusCount === 1 ? "" : "s"} marked Included ${adjustedDeliverableStatusCount === 1 ? "was" : "were"} changed to Conditional due to unlinked or unconfirmed requirements.`
    );
  }

  // Step 6: Validate references strictly, deduplicate, and prioritise client questions
  const prioritized = prioritizeAndDeduplicateQuestions(raw.clientQuestions, {
    unclearRequirementTempIdMap,
    missingDecisionTempIdMap,
    contradictionTempIdMap,
  });
  warnings.push(...prioritized.warnings);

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
    clientQuestions: prioritized.questions,
    metadata: {
      totalAtomicRequirements: reqWithSpans.length,
      downgradedCount,
      unverifiedQuoteCount,
      warnings,
      semanticCheckMode: semanticBatch.mode,
    },
  };
}
