import "server-only";
import type { EstimateTask, ProjectEstimate } from "@/features/estimation/types/estimate";
import type { RequirementItem } from "@/features/brief-analysis/types/analysis";
import {
  generateStructuredJson,
  type StructuredGenerationOptions,
  type StructuredGenerationResult,
} from "@/server/ai/gemini-client";
import {
  ESTIMATION_JSON_SCHEMA,
  ESTIMATION_SYSTEM_INSTRUCTION,
  buildEstimationPrompt,
} from "@/server/ai/prompts/estimation";
import {
  rawGeminiEstimateSchema,
  type GenerateEstimateRequest,
} from "@/lib/schemas/estimate";
import { parseModelJson, ValidationError } from "@/server/validation/analysis-validator";
import {
  computeRequirementFingerprint,
  round2,
  validateTaskHours,
} from "@/lib/utils/pert";
import { createId } from "@/lib/utils/id";
import { inferRequirementKind, isBuildScopeKind } from "@/lib/utils/requirement-kind";

export class InsufficientScopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InsufficientScopeError";
  }
}

/**
 * Strictly filters only evidence-verified Confirmed BUILD requirements
 * (features and deliverables). Excludes unclear, stale/edited, unverified,
 * unsupported items AND excludes non-build constraints, timelines, budgets,
 * technology preferences, and design preferences so a "24-hour deadline" can
 * never be estimated as a software feature.
 */
export function filterVerifiedConfirmedRequirements(
  items: RequirementItem[]
): RequirementItem[] {
  return items.filter((req) => {
    if (
      req.classification !== "confirmed" ||
      req.evidenceStale ||
      !req.evidence.sourceSpan.verified ||
      req.evidence.semanticSupport.status !== "supported"
    ) {
      return false;
    }
    const kind = inferRequirementKind(req);
    return isBuildScopeKind(kind);
  });
}

const NON_IMPLEMENTATION_TASK_PATTERN =
  /\b(timeline\s+(?:and|&)\s+scope\s+alignment|deadline\s+alignment|schedule\s+alignment)\b/i;

/**
 * Validates raw Gemini WBS tasks against real verified requirement IDs and
 * strict PERT ordering constraints (O > 0, M >= O, P >= M).
 */
export function normalizeAndValidateEstimateTasks(
  rawTasks: Array<{
    id: string;
    name: string;
    description: string;
    linkedRequirementIds: string[];
    optimisticHours: number;
    mostLikelyHours: number;
    pessimisticHours: number;
    assumptions: string[];
    dependencies: string[];
  }>,
  allowedRequirementIds: Set<string>
): { tasks: EstimateTask[]; rejectedCount: number } {
  const tasks: EstimateTask[] = [];
  const seenTaskIds = new Set<string>();
  let rejectedCount = 0;

  for (const raw of rawTasks) {
    const validLinks = Array.from(
      new Set(
        raw.linkedRequirementIds
          .map((id) => id.trim())
          .filter((id) => allowedRequirementIds.has(id))
      )
    );

    // Reject unlinked, fabricated-ID, or constraint-alignment tasks
    if (validLinks.length === 0) {
      rejectedCount++;
      continue;
    }
    if (NON_IMPLEMENTATION_TASK_PATTERN.test(raw.name)) {
      rejectedCount++;
      continue;
    }

    const o = round2(raw.optimisticHours);
    const m = round2(raw.mostLikelyHours);
    const p = round2(raw.pessimisticHours);
    if (validateTaskHours(o, m, p)) {
      rejectedCount++;
      continue;
    }

    let taskId = raw.id.trim().replace(/[^A-Za-z0-9_-]/g, "") || `task_${tasks.length + 1}`;
    if (seenTaskIds.has(taskId)) {
      taskId = `task_${tasks.length + 1}`;
    }
    seenTaskIds.add(taskId);

    tasks.push({
      id: taskId,
      name: raw.name.trim(),
      description: raw.description.trim(),
      linkedRequirementIds: validLinks,
      optimisticHours: o,
      mostLikelyHours: m,
      pessimisticHours: p,
      assumptions: raw.assumptions.map((a) => a.trim()).filter(Boolean),
      dependencies: raw.dependencies.map((d) => d.trim()).filter(Boolean),
    });
  }

  // Keep only dependencies that resolve to actual validated task IDs
  const validTaskIdSet = new Set(tasks.map((t) => t.id));
  const cleanedTasks = tasks.map((task) => ({
    ...task,
    dependencies: task.dependencies.filter(
      (depId) => depId !== task.id && validTaskIdSet.has(depId)
    ),
  }));

  return { tasks: cleanedTasks, rejectedCount };
}

export interface GenerateEstimateDeps {
  generateJson?: (
    options: StructuredGenerationOptions
  ) => Promise<StructuredGenerationResult>;
}

/**
 * Generates an AI-suggested preliminary WBS strictly grounded in
 * evidence-verified Confirmed requirements and their valid included deliverables.
 */
export async function generatePreliminaryEstimate(
  input: GenerateEstimateRequest,
  deps: GenerateEstimateDeps = {}
): Promise<ProjectEstimate> {
  const verifiedConfirmed = filterVerifiedConfirmedRequirements(
    input.confirmedRequirements
  );

  if (verifiedConfirmed.length === 0) {
    throw new InsufficientScopeError(
      "Estimate incomplete: at least one evidence-verified Confirmed feature or deliverable is required (deadlines, budgets, and language preferences are constraints, not build tasks)."
    );
  }

  const allowedReqIds = new Set(verifiedConfirmed.map((r) => r.id));

  // Only pass included deliverables whose links belong entirely to verified confirmed items
  const validDeliverables = input.deliverables
    .filter(
      (d) =>
        d.status === "included" &&
        d.linkedRequirementIds.length > 0 &&
        d.linkedRequirementIds.every((id) => allowedReqIds.has(id))
    )
    .map((d) => ({
      id: d.id,
      title: d.title,
      description: d.description,
      linkedRequirementIds: d.linkedRequirementIds,
    }));

  const generateJson = deps.generateJson ?? generateStructuredJson;
  const response = await generateJson({
    systemInstruction: ESTIMATION_SYSTEM_INSTRUCTION,
    input: buildEstimationPrompt({
      projectTitle: input.projectTitle,
      summary: input.summary,
      confirmedRequirements: verifiedConfirmed.map((r) => ({
        id: r.id,
        title: r.title,
        statement: r.statement,
        category: r.category,
      })),
      deliverables: validDeliverables,
    }),
    schema: ESTIMATION_JSON_SCHEMA,
    temperature: 0.1,
    stage: "primary",
    timeoutMs: 25000,
  });

  const parsedJson = parseModelJson(response.text);
  const validated = rawGeminiEstimateSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new ValidationError(
      "AI_RESPONSE_INVALID",
      "The estimation model returned an unexpected response structure."
    );
  }

  const { tasks } = normalizeAndValidateEstimateTasks(
    validated.data.tasks,
    allowedReqIds
  );

  if (tasks.length === 0) {
    throw new ValidationError(
      "AI_RESPONSE_INVALID",
      "No valid tasks referencing verified Confirmed requirements could be produced."
    );
  }

  const baselineRequirementHashes: Record<string, string> = {};
  for (const req of verifiedConfirmed) {
    baselineRequirementHashes[req.id] = computeRequirementFingerprint(req);
  }

  return {
    id: createId("est"),
    generatedAt: new Date().toISOString(),
    modelUsed: response.model,
    tasks,
    // Never invent the freelancer's actual hourly rate.
    hourlyRate: null,
    currency: "INR",
    contingencyPercent: 15,
    externalExpenses: [],
    baselineConfirmedIds: verifiedConfirmed.map((r) => r.id),
    baselineRequirementHashes,
    isStale: false,
    notes: validated.data.notes?.trim() || undefined,
  };
}
