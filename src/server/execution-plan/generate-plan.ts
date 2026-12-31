import "server-only";
import type {
  DesignDirectionRecommendation,
  ExecutionStepItem,
  ProjectExecutionPlan,
  TechStackRecommendation,
} from "@/features/execution-plan/types/plan";
import {
  generateStructuredJson,
  type StructuredGenerationOptions,
  type StructuredGenerationResult,
} from "@/server/ai/gemini-client";
import {
  EXECUTION_PLAN_JSON_SCHEMA,
  EXECUTION_PLAN_SYSTEM_INSTRUCTION,
  buildExecutionPlanPrompt,
} from "@/server/ai/prompts/execution-plan";
import {
  rawGeminiExecutionPlanSchema,
  type GenerateExecutionPlanRequest,
  type RawGeminiExecutionPlan,
} from "@/lib/schemas/execution-plan";
import { filterVerifiedConfirmedRequirements } from "@/server/estimation/generate-estimate";
import { verifyQuotation } from "@/server/evidence/verify-quotation";
import { parseModelJson, ValidationError } from "@/server/validation/analysis-validator";
import { computeRequirementFingerprint, round2, validateTaskHours } from "@/lib/utils/pert";
import { createId } from "@/lib/utils/id";

/**
 * Normalizes and strictly validates a raw Gemini execution plan:
 * - Verifies verbatim quotes for any item marked "client_specified" — if not matched
 *   in originalRequest, demotes it cleanly to "ai_proposed" / "pending_approval".
 * - Ensures requirement-origin steps link ONLY to real verified Confirmed requirement IDs.
 * - Cleans self-dependencies and unknown dependency IDs, keeping dependency ordering safe.
 * - Marks tasks blocked by pending decisions as status="blocked".
 */
export function normalizeExecutionPlan(input: {
  raw: RawGeminiExecutionPlan;
  originalRequest: string;
  modelUsed: string;
  allowedConfirmedIds: Set<string>;
  baselineRequirementHashes: Record<string, string>;
}): ProjectExecutionPlan {
  const { raw, originalRequest, modelUsed, allowedConfirmedIds, baselineRequirementHashes } = input;

  // 1. Validate tech stack source honesty
  const techStack: TechStackRecommendation[] = raw.techStack.map((item, idx) => {
    const rawQuote = item.quote?.trim();
    const span = rawQuote ? verifyQuotation(originalRequest, rawQuote) : null;
    const isTrulyClientSpecified =
      item.source === "client_specified" && Boolean(span?.verified);

    return {
      id: `tech_${idx + 1}`,
      layer: item.layer.trim(),
      recommended: item.recommended.trim(),
      rationale: item.rationale.trim(),
      source: isTrulyClientSpecified ? "client_specified" : "ai_proposed",
      quote: span?.verified ? span.quote : rawQuote,
      quoteVerified: span ? span.verified : undefined,
      alternatives: item.alternatives.filter(Boolean),
      approvalStatus: isTrulyClientSpecified ? "client_specified" : "pending_approval",
    };
  });

  // 2. Validate design preferences honesty
  const verifiedPrefs = raw.designDirection.clientPreferences
    .map((pref) => {
      const rawQuote = pref.quote?.trim();
      const span = rawQuote ? verifyQuotation(originalRequest, rawQuote) : null;
      return {
        aspect: pref.aspect.trim(),
        value: pref.value.trim(),
        quote: span?.verified ? span.quote : rawQuote,
        quoteVerified: span ? span.verified : false,
      };
    })
    .filter((pref) => pref.quoteVerified);

  const designDirection: DesignDirectionRecommendation = {
    status:
      raw.designDirection.status === "client_specified" && verifiedPrefs.length > 0
        ? "client_specified"
        : "open_decision",
    clientPreferences: verifiedPrefs,
    proposedDirection: raw.designDirection.proposedDirection,
    rationale: raw.designDirection.rationale.trim(),
    approvalStatus:
      raw.designDirection.status === "client_specified" && verifiedPrefs.length > 0
        ? "client_specified"
        : "pending_approval",
  };

  // 3. Validate steps, task IDs, requirement traceability, and PERT hour hints
  const seenIds = new Set<string>();
  const preliminarySteps: ExecutionStepItem[] = [];

  for (const step of raw.steps) {
    let id = step.id.trim().replace(/[^A-Za-z0-9_-]/g, "") || `task_${preliminarySteps.length + 1}`;
    if (seenIds.has(id)) {
      id = `task_${preliminarySteps.length + 1}`;
    }
    seenIds.add(id);

    const validLinks = Array.from(
      new Set(
        step.linkedRequirementIds
          .map((reqId) => reqId.trim())
          .filter((reqId) => allowedConfirmedIds.has(reqId))
      )
    );

    // Requirement-origin tasks must reference at least one real verified Confirmed requirement.
    // Otherwise reclassify honestly as "recommendation" awaiting approval.
    const origin =
      step.origin === "requirement" && validLinks.length === 0
        ? "recommendation"
        : step.origin;

    let o = step.optimisticHours !== undefined ? round2(step.optimisticHours) : undefined;
    let m = step.mostLikelyHours !== undefined ? round2(step.mostLikelyHours) : undefined;
    let p = step.pessimisticHours !== undefined ? round2(step.pessimisticHours) : undefined;
    if (o !== undefined && m !== undefined && p !== undefined && validateTaskHours(o, m, p)) {
      o = undefined;
      m = undefined;
      p = undefined;
    }

    preliminarySteps.push({
      id,
      stepNumber: preliminarySteps.length + 1,
      phase: step.phase.trim(),
      title: step.title.trim(),
      whatToDo: step.whatToDo.trim(),
      whyNecessary: step.whyNecessary.trim(),
      toolsAndTech: step.toolsAndTech.filter(Boolean),
      origin,
      linkedRequirementIds: validLinks,
      dependencies: step.dependencies.map((d) => d.trim()).filter(Boolean),
      expectedOutput: step.expectedOutput.trim(),
      completionCriteria: step.completionCriteria.trim(),
      recommendedTests: step.recommendedTests.filter(Boolean),
      risksOrDecisions: step.risksOrDecisions.filter(Boolean),
      blockedByPendingDecision: step.blockedByPendingDecision,
      status: step.blockedByPendingDecision ? "blocked" : "not_started",
      optimisticHours: o,
      mostLikelyHours: m,
      pessimisticHours: p,
    });
  }

  // Clean dependencies so they only reference real prior step IDs (prevents cycles & broken links)
  const priorIds = new Set<string>();
  const steps: ExecutionStepItem[] = preliminarySteps.map((step, idx) => {
    const cleanDeps = Array.from(new Set(step.dependencies)).filter(
      (depId) => depId !== step.id && priorIds.has(depId)
    );
    priorIds.add(step.id);
    return {
      ...step,
      stepNumber: idx + 1,
      dependencies: cleanDeps,
    };
  });

  return {
    id: createId("plan"),
    generatedAt: new Date().toISOString(),
    modelUsed,
    projectType: raw.projectType.trim(),
    overview: raw.overview.trim(),
    techStack,
    designDirection,
    engineeringPractices: raw.engineeringPractices,
    steps,
    baselineConfirmedIds: Array.from(allowedConfirmedIds),
    baselineRequirementHashes,
    isStale: false,
  };
}

export interface GenerateExecutionPlanDeps {
  generateJson?: (
    options: StructuredGenerationOptions
  ) => Promise<StructuredGenerationResult>;
}

export async function generateProjectExecutionPlan(
  input: GenerateExecutionPlanRequest,
  deps: GenerateExecutionPlanDeps = {}
): Promise<ProjectExecutionPlan> {
  const verifiedConfirmed = filterVerifiedConfirmedRequirements(
    input.confirmedRequirements
  );

  const allowedConfirmedIds = new Set(verifiedConfirmed.map((r) => r.id));
  const baselineRequirementHashes: Record<string, string> = {};
  for (const req of verifiedConfirmed) {
    baselineRequirementHashes[req.id] = computeRequirementFingerprint(req);
  }

  const generateJson = deps.generateJson ?? generateStructuredJson;
  const response = await generateJson({
    systemInstruction: EXECUTION_PLAN_SYSTEM_INSTRUCTION,
    input: buildExecutionPlanPrompt({
      projectTitle: input.projectTitle,
      summary: input.summary,
      originalRequest: input.originalRequest,
      confirmedRequirements: verifiedConfirmed.map((r) => ({
        id: r.id,
        title: r.title,
        statement: r.statement,
        category: r.category,
      })),
      unclearRequirements: input.unclearRequirements.map((r) => ({
        id: r.id,
        title: r.title,
        statement: r.statement,
      })),
      missingDecisions: input.missingDecisions,
      deliverables: input.deliverables.map((d) => ({
        id: d.id,
        title: d.title,
        status: d.status,
        linkedRequirementIds: d.linkedRequirementIds,
      })),
    }),
    schema: EXECUTION_PLAN_JSON_SCHEMA,
    temperature: 0.15,
    stage: "primary",
    timeoutMs: 30000,
  });

  const parsed = parseModelJson(response.text);
  const validated = rawGeminiExecutionPlanSchema.safeParse(parsed);
  if (!validated.success) {
    throw new ValidationError(
      "AI_RESPONSE_INVALID",
      "The execution plan model returned an unexpected response structure."
    );
  }

  return normalizeExecutionPlan({
    raw: validated.data,
    originalRequest: input.originalRequest,
    modelUsed: response.model,
    allowedConfirmedIds,
    baselineRequirementHashes,
  });
}
