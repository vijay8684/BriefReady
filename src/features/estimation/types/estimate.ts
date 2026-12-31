export type EstimateCurrency = "INR" | "USD" | "EUR" | "GBP";

export interface EstimateTask {
  id: string;
  name: string;
  description: string;
  linkedRequirementIds: string[];
  optimisticHours: number;
  mostLikelyHours: number;
  pessimisticHours: number;
  assumptions: string[];
  dependencies: string[];
}

export interface ExternalExpenseItem {
  id: string;
  name: string;
  amount: number;
  note?: string;
}

export interface ProjectEstimate {
  id: string;
  generatedAt: string;
  modelUsed: string;
  tasks: EstimateTask[];
  /** Empty string / null until the freelancer enters their own rate. */
  hourlyRate: number | null;
  currency: EstimateCurrency;
  contingencyPercent: number;
  externalExpenses: ExternalExpenseItem[];
  /** Snapshot of confirmed requirement statements at generation time for staleness checks. */
  baselineConfirmedIds: string[];
  baselineRequirementHashes: Record<string, string>;
  /** True when a linked confirmed requirement has been edited, downgraded, or removed. */
  isStale?: boolean;
  staleReason?: string;
  notes?: string;
}

export interface PertSummary {
  taskExpectedHours: Record<string, number>;
  totalOptimisticHours: number;
  totalExpectedHours: number;
  totalPessimisticHours: number;
  optimisticLabourCost: number | null;
  expectedLabourCost: number | null;
  pessimisticLabourCost: number | null;
  contingencyAmount: number | null;
  suggestedPlanningBudget: number | null;
  externalExpensesTotal: number;
  /** Suggested planning budget + external expenses (null when hourly rate is missing). */
  totalEstimatedCostWithExpenses: number | null;
}
