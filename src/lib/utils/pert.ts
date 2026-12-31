import type {
  EstimateCurrency,
  EstimateTask,
  ExternalExpenseItem,
  PertSummary,
} from "@/features/estimation/types/estimate";
import type { RequirementItem } from "@/features/brief-analysis/types/analysis";

export const CURRENCY_SYMBOL: Record<EstimateCurrency, string> = {
  INR: "₹",
  USD: "$",
  EUR: "€",
  GBP: "£",
};

const CURRENCY_LOCALE: Record<EstimateCurrency, string> = {
  INR: "en-IN",
  USD: "en-US",
  EUR: "de-DE",
  GBP: "en-GB",
};

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Deterministic full-precision PERT formula: E = (O + 4M + P) / 6
 * Used internally before rounding display outputs.
 */
export function calculatePertHoursExact(
  optimistic: number,
  mostLikely: number,
  pessimistic: number
): number {
  return (optimistic + 4 * mostLikely + pessimistic) / 6;
}

/**
 * Display-rounded PERT formula: E = (O + 4M + P) / 6
 */
export function calculatePertHours(
  optimistic: number,
  mostLikely: number,
  pessimistic: number
): number {
  return round2(calculatePertHoursExact(optimistic, mostLikely, pessimistic));
}

export function validateTaskHours(
  optimistic: number,
  mostLikely: number,
  pessimistic: number
): string | null {
  if (!Number.isFinite(optimistic) || optimistic <= 0) {
    return "Optimistic hours (O) must be greater than 0.";
  }
  if (!Number.isFinite(mostLikely) || mostLikely < optimistic) {
    return "Most-likely hours (M) must be greater than or equal to optimistic hours (O).";
  }
  if (!Number.isFinite(pessimistic) || pessimistic < mostLikely) {
    return "Pessimistic hours (P) must be greater than or equal to most-likely hours (M).";
  }
  return null;
}

export function calculateEstimateSummary(input: {
  tasks: EstimateTask[];
  hourlyRate: number | null;
  contingencyPercent: number;
  externalExpenses: ExternalExpenseItem[];
}): PertSummary {
  const taskExpectedHours: Record<string, number> = {};
  let rawOptimisticHours = 0;
  let rawExpectedHours = 0;
  let rawPessimisticHours = 0;

  for (const task of input.tasks) {
    const exactExpected = calculatePertHoursExact(
      task.optimisticHours,
      task.mostLikelyHours,
      task.pessimisticHours
    );
    taskExpectedHours[task.id] = round2(exactExpected);
    rawOptimisticHours += task.optimisticHours;
    rawExpectedHours += exactExpected;
    rawPessimisticHours += task.pessimisticHours;
  }

  const totalOptimisticHours = round2(rawOptimisticHours);
  const totalExpectedHours = round2(rawExpectedHours);
  const totalPessimisticHours = round2(rawPessimisticHours);

  const hasValidRate =
    input.hourlyRate !== null &&
    Number.isFinite(input.hourlyRate) &&
    input.hourlyRate > 0;

  const rate = hasValidRate ? input.hourlyRate! : 0;
  const clampedContingency = Math.max(
    0,
    Math.min(100, Number.isFinite(input.contingencyPercent) ? input.contingencyPercent : 0)
  );

  // Full internal precision for pricing arithmetic; round only outputs to 2 decimals.
  const rawOptimisticCost = hasValidRate ? rawOptimisticHours * rate : null;
  const rawExpectedCost = hasValidRate ? rawExpectedHours * rate : null;
  const rawPessimisticCost = hasValidRate ? rawPessimisticHours * rate : null;
  const rawContingency =
    rawExpectedCost !== null ? rawExpectedCost * (clampedContingency / 100) : null;
  const rawSuggestedBudget =
    rawExpectedCost !== null && rawContingency !== null
      ? rawExpectedCost + rawContingency
      : null;

  const externalExpensesTotal = round2(
    input.externalExpenses.reduce(
      (sum, item) => sum + (Number.isFinite(item.amount) && item.amount > 0 ? item.amount : 0),
      0
    )
  );

  return {
    taskExpectedHours,
    totalOptimisticHours,
    totalExpectedHours,
    totalPessimisticHours,
    optimisticLabourCost: rawOptimisticCost !== null ? round2(rawOptimisticCost) : null,
    expectedLabourCost: rawExpectedCost !== null ? round2(rawExpectedCost) : null,
    pessimisticLabourCost: rawPessimisticCost !== null ? round2(rawPessimisticCost) : null,
    contingencyAmount: rawContingency !== null ? round2(rawContingency) : null,
    suggestedPlanningBudget:
      rawSuggestedBudget !== null ? round2(rawSuggestedBudget) : null,
    externalExpensesTotal,
    totalEstimatedCostWithExpenses:
      rawSuggestedBudget !== null
        ? round2(rawSuggestedBudget + externalExpensesTotal)
        : null,
  };
}

export function formatMoney(amount: number, currency: EstimateCurrency): string {
  const hasCents = Math.abs(amount - Math.round(amount)) > 0.005;
  try {
    return new Intl.NumberFormat(CURRENCY_LOCALE[currency], {
      style: "currency",
      currency,
      minimumFractionDigits: hasCents ? 2 : 0,
      maximumFractionDigits: hasCents ? 2 : 0,
    }).format(amount);
  } catch {
    return `${CURRENCY_SYMBOL[currency]}${amount.toLocaleString(undefined, {
      minimumFractionDigits: hasCents ? 2 : 0,
      maximumFractionDigits: hasCents ? 2 : 0,
    })}`;
  }
}

export function computeRequirementFingerprint(req: RequirementItem): string {
  return `${req.classification}|${Boolean(req.evidenceStale)}|${req.statement.trim()}`;
}

import type { ProjectExecutionPlan } from "@/features/execution-plan/types/plan";
import type { ProjectEstimate } from "@/features/estimation/types/estimate";

/**
 * Synchronizes PERT estimate tasks with the Project Execution Plan using the
 * exact same task IDs. Preserves any freelancer-edited O/M/P hours and flags
 * changed tasks for review without inventing an hourly rate.
 */
const CONSTRAINT_ONLY_TASK =
  /\b(timeline\s+(?:and|&)\s+scope\s+alignment|deadline\s+alignment|schedule\s+alignment)\b/i;

export function buildEstimateFromExecutionPlan(
  plan: ProjectExecutionPlan,
  existingEstimate: ProjectEstimate | null,
  allowedBuildRequirementIds?: Set<string>
): ProjectEstimate {
  const existingMap = new Map(
    (existingEstimate?.tasks ?? []).map((t) => [t.id, t])
  );

  const tasks: EstimateTask[] = plan.steps
    .filter((step) => {
      if (CONSTRAINT_ONLY_TASK.test(step.title)) return false;
      if (step.origin === "recommendation" && step.linkedRequirementIds.length === 0) {
        return false;
      }
      if (allowedBuildRequirementIds && step.linkedRequirementIds.length > 0) {
        return step.linkedRequirementIds.some((id) => allowedBuildRequirementIds.has(id));
      }
      return step.linkedRequirementIds.length > 0 || step.origin === "prerequisite";
    })
    .map((step) => {
      const prior = existingMap.get(step.id);
      const o = prior?.optimisticHours ?? step.optimisticHours ?? 2;
      const m = prior?.mostLikelyHours ?? step.mostLikelyHours ?? Math.max(o, 4);
      const p = prior?.pessimisticHours ?? step.pessimisticHours ?? Math.max(m, 6);

      return {
        id: step.id,
        name: step.title,
        description: step.whatToDo,
        linkedRequirementIds: step.linkedRequirementIds,
        optimisticHours: o,
        mostLikelyHours: m,
        pessimisticHours: p,
        assumptions:
          prior?.assumptions.length
            ? prior.assumptions
            : step.risksOrDecisions.slice(0, 3),
        dependencies: step.dependencies,
      };
    });

  return {
    id: existingEstimate?.id ?? `est_${plan.id}`,
    generatedAt: new Date().toISOString(),
    modelUsed: plan.modelUsed,
    tasks,
    hourlyRate: existingEstimate?.hourlyRate ?? null,
    currency: existingEstimate?.currency ?? "INR",
    contingencyPercent: existingEstimate?.contingencyPercent ?? 15,
    externalExpenses: existingEstimate?.externalExpenses ?? [],
    baselineConfirmedIds: plan.baselineConfirmedIds,
    baselineRequirementHashes: plan.baselineRequirementHashes,
    isStale: plan.isStale ?? false,
    staleReason: plan.staleReason,
    notes: existingEstimate?.notes,
  };
}

/**
 * Checks whether any requirement referenced by an estimate has been edited,
 * invalidated, moved out of Confirmed, or deleted.
 */
export function checkEstimateStaleness(
  baselineIds: string[],
  baselineHashes: Record<string, string>,
  currentConfirmed: RequirementItem[]
): { isStale: boolean; reason?: string } {
  const confirmedMap = new Map(currentConfirmed.map((req) => [req.id, req]));

  for (const id of baselineIds) {
    const current = confirmedMap.get(id);
    if (!current) {
      return {
        isStale: true,
        reason: `Linked requirement "${id}" is no longer in evidence-verified Confirmed scope.`,
      };
    }
    if (current.evidenceStale) {
      return {
        isStale: true,
        reason: `Linked requirement "${current.title}" was edited and requires evidence re-verification.`,
      };
    }
    const prevHash = baselineHashes[id];
    if (prevHash && computeRequirementFingerprint(current) !== prevHash) {
      return {
        isStale: true,
        reason: `Linked requirement "${current.title}" changed since this estimate was generated.`,
      };
    }
  }

  return { isStale: false };
}
