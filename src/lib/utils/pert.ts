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
 * Deterministic PERT formula: E = (O + 4M + P) / 6
 */
export function calculatePertHours(
  optimistic: number,
  mostLikely: number,
  pessimistic: number
): number {
  return round2((optimistic + 4 * mostLikely + pessimistic) / 6);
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
  let totalOptimisticHours = 0;
  let totalExpectedHours = 0;
  let totalPessimisticHours = 0;

  for (const task of input.tasks) {
    const expected = calculatePertHours(
      task.optimisticHours,
      task.mostLikelyHours,
      task.pessimisticHours
    );
    taskExpectedHours[task.id] = expected;
    totalOptimisticHours += task.optimisticHours;
    totalExpectedHours += expected;
    totalPessimisticHours += task.pessimisticHours;
  }

  totalOptimisticHours = round2(totalOptimisticHours);
  totalExpectedHours = round2(totalExpectedHours);
  totalPessimisticHours = round2(totalPessimisticHours);

  const hasValidRate =
    input.hourlyRate !== null &&
    Number.isFinite(input.hourlyRate) &&
    input.hourlyRate > 0;

  const rate = hasValidRate ? input.hourlyRate! : 0;
  const clampedContingency = Math.max(
    0,
    Math.min(100, Number.isFinite(input.contingencyPercent) ? input.contingencyPercent : 0)
  );

  const optimisticLabourCost = hasValidRate ? round2(totalOptimisticHours * rate) : null;
  const expectedLabourCost = hasValidRate ? round2(totalExpectedHours * rate) : null;
  const pessimisticLabourCost = hasValidRate ? round2(totalPessimisticHours * rate) : null;
  const contingencyAmount =
    expectedLabourCost !== null
      ? round2(expectedLabourCost * (clampedContingency / 100))
      : null;
  const suggestedPlanningBudget =
    expectedLabourCost !== null && contingencyAmount !== null
      ? round2(expectedLabourCost + contingencyAmount)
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
    optimisticLabourCost,
    expectedLabourCost,
    pessimisticLabourCost,
    contingencyAmount,
    suggestedPlanningBudget,
    externalExpensesTotal,
  };
}

export function formatMoney(amount: number, currency: EstimateCurrency): string {
  try {
    return new Intl.NumberFormat(CURRENCY_LOCALE[currency], {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${CURRENCY_SYMBOL[currency]}${Math.round(amount).toLocaleString()}`;
  }
}

export function computeRequirementFingerprint(req: RequirementItem): string {
  return `${req.classification}|${Boolean(req.evidenceStale)}|${req.statement.trim()}`;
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
