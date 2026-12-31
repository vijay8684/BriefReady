"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calculator,
  ChevronDown,
  ChevronUp,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type {
  ApiResponse,
  BriefAnalysisResult,
  EstimateCurrency,
  EstimateTask,
  ExternalExpenseItem,
  ProjectEstimate,
} from "@/types";
import type { ProjectExecutionPlan } from "@/features/execution-plan/types/plan";
import { Button } from "@/components/ui/button";
import {
  CURRENCY_SYMBOL,
  buildEstimateFromExecutionPlan,
  calculateEstimateSummary,
  calculatePertHoursExact,
  formatMoney,
  round2,
  validateTaskHours,
} from "@/lib/utils/pert";
import { inferRequirementKind, isBuildScopeKind } from "@/lib/utils/requirement-kind";
import { createId } from "@/lib/utils/id";

interface PreliminaryEstimateProps {
  analysis: BriefAnalysisResult;
  estimate: ProjectEstimate | null;
  executionPlan?: ProjectExecutionPlan | null;
  onChange: (estimate: ProjectEstimate | null) => void;
}

const CURRENCIES: EstimateCurrency[] = ["INR", "USD", "EUR", "GBP"];

export function PreliminaryEstimate({
  analysis,
  estimate,
  executionPlan,
  onChange,
}: PreliminaryEstimateProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [expandedTaskIds, setExpandedTaskIds] = useState<Set<string>>(new Set());
  const [showExpenses, setShowExpenses] = useState(false);
  const [expenseName, setExpenseName] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");

  // Strictly count ONLY verified Confirmed FEATURES and DELIVERABLES (never deadlines or tech constraints)
  const verifiedBuildRequirements = useMemo(
    () =>
      analysis.confirmedRequirements.filter(
        (req) =>
          req.classification === "confirmed" &&
          !req.evidenceStale &&
          req.evidence.sourceSpan.verified &&
          req.evidence.semanticSupport.status === "supported" &&
          isBuildScopeKind(inferRequirementKind(req))
      ),
    [analysis.confirmedRequirements]
  );

  const hasUnclearBuildItems = useMemo(
    () =>
      analysis.unclearRequirements.some((req) =>
        isBuildScopeKind(inferRequirementKind(req))
      ),
    [analysis.unclearRequirements]
  );

  const summary = useMemo(() => {
    if (!estimate) return null;
    return calculateEstimateSummary({
      tasks: estimate.tasks,
      hourlyRate: estimate.hourlyRate,
      contingencyPercent: estimate.contingencyPercent,
      externalExpenses: estimate.externalExpenses,
    });
  }, [estimate]);

  const hasValidRate =
    estimate !== null &&
    estimate.hourlyRate !== null &&
    Number.isFinite(estimate.hourlyRate) &&
    estimate.hourlyRate > 0;

  function toggleTaskDetails(taskId: string) {
    setExpandedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  }

  async function handleGenerateEstimate() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/estimate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectTitle: analysis.projectTitle,
          summary: analysis.summary,
          confirmedRequirements: analysis.confirmedRequirements,
          deliverables: analysis.deliverables.map((d) => ({
            id: d.id,
            title: d.title,
            description: d.description,
            status: d.status,
            linkedRequirementIds: d.linkedRequirementIds,
          })),
        }),
      });
      const payload = (await response.json()) as ApiResponse<ProjectEstimate>;
      if (!response.ok || !payload.ok) {
        setError(
          payload.ok
            ? "Failed to generate preliminary estimate."
            : payload.error.message
        );
        return;
      }
      if (estimate) {
        onChange({
          ...payload.data,
          hourlyRate: estimate.hourlyRate,
          currency: estimate.currency,
          contingencyPercent: estimate.contingencyPercent,
          externalExpenses: estimate.externalExpenses,
        });
      } else {
        onChange(payload.data);
      }
    } catch {
      setError("Could not reach the estimation service. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function handleSyncFromPlan() {
    if (!executionPlan) return;
    const allowedIds = new Set(verifiedBuildRequirements.map((r) => r.id));
    onChange(buildEstimateFromExecutionPlan(executionPlan, estimate, allowedIds));
  }

  function updateTask(taskId: string, patch: Partial<EstimateTask>) {
    if (!estimate) return;
    onChange({
      ...estimate,
      tasks: estimate.tasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t)),
    });
  }

  function addTask() {
    if (!estimate) return;
    const defaultReq = verifiedBuildRequirements[0]?.id ?? "";
    if (!defaultReq) return;
    const id = createId("task");
    onChange({
      ...estimate,
      tasks: [
        ...estimate.tasks,
        {
          id,
          name: "New implementation task",
          description: "Describe the work required.",
          linkedRequirementIds: [defaultReq],
          optimisticHours: 2,
          mostLikelyHours: 4,
          pessimisticHours: 6,
          assumptions: [],
          dependencies: [],
        },
      ],
    });
    setShowBreakdown(true);
    setExpandedTaskIds((prev) => new Set(prev).add(id));
  }

  function deleteTask(taskId: string) {
    if (!estimate) return;
    onChange({
      ...estimate,
      tasks: estimate.tasks.filter((t) => t.id !== taskId),
    });
  }

  function addExternalExpense() {
    if (!estimate) return;
    const name = expenseName.trim();
    const amount = Number(expenseAmount);
    if (!name || !Number.isFinite(amount) || amount <= 0) return;
    const nextItem: ExternalExpenseItem = {
      id: createId("exp"),
      name,
      amount: round2(amount),
    };
    onChange({
      ...estimate,
      externalExpenses: [...estimate.externalExpenses, nextItem],
    });
    setExpenseName("");
    setExpenseAmount("");
  }

  function deleteExternalExpense(id: string) {
    if (!estimate) return;
    onChange({
      ...estimate,
      externalExpenses: estimate.externalExpenses.filter((e) => e.id !== id),
    });
  }

  return (
    <section
      id="section-estimate"
      aria-labelledby="estimate-heading"
      className="scroll-mt-24 rounded-lg border border-border bg-surface p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-2.5">
          <Calculator className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <h3 id="estimate-heading" className="text-base font-semibold text-foreground">
              Preliminary Project Estimate
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              AI-suggested effort estimate &mdash; review and edit before sharing.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {executionPlan &&
          executionPlan.steps.length > 0 &&
          verifiedBuildRequirements.length > 0 ? (
            <Button size="sm" variant="secondary" onClick={handleSyncFromPlan}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Sync from build plan
            </Button>
          ) : null}
          <Button
            size="sm"
            variant={estimate ? "secondary" : "default"}
            onClick={handleGenerateEstimate}
            disabled={loading || verifiedBuildRequirements.length === 0}
          >
            {loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Estimating...
              </>
            ) : estimate ? (
              <>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Recalculate
              </>
            ) : (
              <>
                <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
                Generate estimate
              </>
            )}
          </Button>
        </div>
      </div>

      {estimate?.isStale ? (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-md border border-unclear-border bg-unclear-bg px-3.5 py-2.5 text-xs text-unclear-text"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            <strong>Estimate requires review:</strong>{" "}
            {estimate.staleReason ??
              "Linked approved requirements changed after this estimate was created."}
          </span>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="mt-3 text-xs font-medium text-missing-text">
          {error}
        </p>
      ) : null}

      {verifiedBuildRequirements.length === 0 ? (
        <div className="mt-4 rounded-md border border-dashed border-border bg-background px-4 py-6 text-sm text-muted-foreground">
          <p className="font-semibold text-foreground">
            Estimate incomplete &mdash; insufficient confirmed build scope.
          </p>
          <p className="mt-1 text-xs leading-5">
            Deadlines, budgets, and language preferences are project constraints, not
            implementation tasks. Clarify the items below first so BriefReady does not
            invent a price:
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
            {analysis.unclearRequirements.slice(0, 4).map((r) => (
              <li key={r.id}>Needs clarification: {r.title}</li>
            ))}
            {analysis.missingDecisions.slice(0, 4).map((m) => (
              <li key={m.id}>Missing decision: {m.topic}</li>
            ))}
          </ul>
        </div>
      ) : !estimate ? (
        <div className="mt-4 rounded-md border border-dashed border-border bg-background px-4 py-6 text-center text-sm text-muted-foreground">
          Click <strong>Generate estimate</strong> to estimate the{" "}
          {verifiedBuildRequirements.length} verified{" "}
          {verifiedBuildRequirements.length === 1 ? "feature" : "features"} (unclear
          items, missing decisions, and constraints are excluded).
        </div>
      ) : (
        <div className="mt-5 space-y-5">
          {hasUnclearBuildItems || analysis.missingDecisions.length > 0 ? (
            <p className="text-xs text-unclear-text">
              <strong>Partial estimate:</strong> covers verified Confirmed features and
              deliverables only. Unclear requirements, missing decisions, and unapproved
              proposals are excluded.
            </p>
          ) : null}

          {/* LEVEL A — ESTIMATE SUMMARY */}
          {summary ? (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-md border border-border bg-background p-4">
                  <p className="text-xs text-muted-foreground">
                    Expected development effort
                  </p>
                  <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                    {summary.totalExpectedHours} person-hours
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Effort, not calendar duration
                  </p>
                </div>

                <div className="rounded-md border border-border bg-background p-4">
                  <p className="text-xs text-muted-foreground">
                    Estimated labour price
                  </p>
                  {hasValidRate && summary.expectedLabourCost !== null ? (
                    <>
                      <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                        {formatMoney(summary.expectedLabourCost, estimate.currency)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        Range:{" "}
                        {formatMoney(summary.optimisticLabourCost!, estimate.currency)}
                        {" – "}
                        {formatMoney(summary.pessimisticLabourCost!, estimate.currency)}
                      </p>
                    </>
                  ) : (
                    <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
                      Enter your hourly rate to calculate project pricing.
                    </p>
                  )}
                </div>

                <div className="rounded-md border border-indigo-200 bg-primary-soft/50 p-4">
                  <p className="text-xs font-medium text-primary">
                    Suggested planning budget
                  </p>
                  {hasValidRate &&
                  summary.suggestedPlanningBudget !== null &&
                  summary.contingencyAmount !== null ? (
                    <>
                      <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                        {formatMoney(summary.suggestedPlanningBudget, estimate.currency)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        Includes {estimate.contingencyPercent}% allowance (
                        {formatMoney(summary.contingencyAmount, estimate.currency)})
                      </p>
                    </>
                  ) : (
                    <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
                      Includes your {estimate.contingencyPercent}% suggested contingency
                      once an hourly rate is entered.
                    </p>
                  )}
                </div>
              </div>

              {summary.externalExpensesTotal > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-background px-4 py-2.5 text-xs">
                  <span className="text-muted-foreground">
                    External expenses (separate from labour):{" "}
                    <strong className="text-foreground">
                      {formatMoney(summary.externalExpensesTotal, estimate.currency)}
                    </strong>
                  </span>
                  {hasValidRate && summary.totalEstimatedCostWithExpenses !== null ? (
                    <span className="font-semibold text-foreground">
                      Total estimated project cost including external expenses:{" "}
                      {formatMoney(
                        summary.totalEstimatedCostWithExpenses,
                        estimate.currency
                      )}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* LEVEL B — COMPACT ESTIMATION INPUTS */}
          <div className="grid gap-3 rounded-md border border-border bg-background p-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="estimate-currency"
                className="mb-1 block text-xs font-medium text-muted-foreground"
              >
                Currency
              </label>
              <select
                id="estimate-currency"
                value={estimate.currency}
                onChange={(e) =>
                  onChange({
                    ...estimate,
                    currency: e.target.value as EstimateCurrency,
                  })
                }
                className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm text-foreground"
              >
                {CURRENCIES.map((cur) => (
                  <option key={cur} value={cur}>
                    {cur} ({CURRENCY_SYMBOL[cur]})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="estimate-rate"
                className="mb-1 block text-xs font-medium text-muted-foreground"
              >
                Hourly rate ({CURRENCY_SYMBOL[estimate.currency]}/hour)
              </label>
              <input
                id="estimate-rate"
                type="number"
                min={1}
                step={50}
                placeholder={`Enter your hourly rate (${CURRENCY_SYMBOL[estimate.currency]}/hour)`}
                value={estimate.hourlyRate ?? ""}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === "") {
                    onChange({ ...estimate, hourlyRate: null });
                    return;
                  }
                  const num = Number(val);
                  onChange({
                    ...estimate,
                    hourlyRate: Number.isFinite(num) && num > 0 ? num : null,
                  });
                }}
                className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm text-foreground"
              />
            </div>
            <div>
              <label
                htmlFor="estimate-contingency"
                className="mb-1 block text-xs font-medium text-muted-foreground"
              >
                Planning contingency (%) &middot; suggested
              </label>
              <input
                id="estimate-contingency"
                type="number"
                min={0}
                max={100}
                step={1}
                value={estimate.contingencyPercent}
                onChange={(e) => {
                  const num = Number(e.target.value);
                  onChange({
                    ...estimate,
                    contingencyPercent: Number.isFinite(num)
                      ? Math.max(0, Math.min(100, num))
                      : 0,
                  });
                }}
                className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm text-foreground"
              />
            </div>
          </div>

          {/* COLLAPSED TASK BREAKDOWN TABLE */}
          <div className="border-t border-border pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowBreakdown((prev) => !prev)}
                className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-foreground hover:text-primary"
                aria-expanded={showBreakdown}
              >
                {showBreakdown ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                View task breakdown and calculations ({estimate.tasks.length}{" "}
                {estimate.tasks.length === 1 ? "task" : "tasks"})
              </button>
              {showBreakdown ? (
                <Button size="sm" variant="ghost" onClick={addTask}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add task
                </Button>
              ) : null}
            </div>

            {showBreakdown ? (
              <div className="mt-3 space-y-3">
                <p className="text-[11px] text-muted-foreground">
                  PERT formula: <code>E = (O + 4M + P) / 6</code> &middot; Totals: O=
                  {summary?.totalOptimisticHours}h, E={summary?.totalExpectedHours}h, P=
                  {summary?.totalPessimisticHours}h person-hours. Arithmetic uses full
                  internal precision; displayed prices are rounded cleanly.
                </p>

                <div className="overflow-hidden rounded-md border border-border">
                  <div className="hidden grid-cols-12 gap-2 border-b border-border bg-background px-3.5 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground sm:grid">
                    <span className="col-span-6">Task</span>
                    <span className="col-span-2 text-right">Expected hrs</span>
                    <span className="col-span-2 text-right">Labour price</span>
                    <span className="col-span-2 text-right">Details</span>
                  </div>
                  <ul className="divide-y divide-border">
                    {estimate.tasks.map((task) => {
                      const exactExpected = calculatePertHoursExact(
                        task.optimisticHours,
                        task.mostLikelyHours,
                        task.pessimisticHours
                      );
                      const taskCost = hasValidRate
                        ? round2(exactExpected * estimate.hourlyRate!)
                        : null;
                      const hourErr = validateTaskHours(
                        task.optimisticHours,
                        task.mostLikelyHours,
                        task.pessimisticHours
                      );
                      const isExpanded = expandedTaskIds.has(task.id);

                      return (
                        <li key={task.id} className="bg-surface">
                          <div className="grid grid-cols-1 items-center gap-2 px-3.5 py-2.5 sm:grid-cols-12">
                            <div className="min-w-0 sm:col-span-6">
                              <p className="truncate text-sm font-medium text-foreground">
                                {task.name}
                              </p>
                              {hourErr ? (
                                <p className="text-[11px] text-missing-text">{hourErr}</p>
                              ) : null}
                            </div>
                            <div className="text-xs tabular-nums text-foreground sm:col-span-2 sm:text-right">
                              {round2(exactExpected)} hrs
                            </div>
                            <div className="text-xs tabular-nums text-foreground sm:col-span-2 sm:text-right">
                              {taskCost !== null
                                ? formatMoney(taskCost, estimate.currency)
                                : "—"}
                            </div>
                            <div className="flex items-center gap-1 sm:col-span-2 sm:justify-end">
                              <button
                                type="button"
                                onClick={() => toggleTaskDetails(task.id)}
                                className="cursor-pointer text-xs font-medium text-primary hover:underline"
                                aria-expanded={isExpanded}
                              >
                                {isExpanded ? "Hide" : "Details"}
                              </button>
                            </div>
                          </div>

                          {isExpanded ? (
                            <div className="space-y-3 border-t border-border bg-background px-4 py-3 text-xs">
                              <div className="flex items-start justify-between gap-2">
                                <input
                                  type="text"
                                  value={task.name}
                                  onChange={(e) =>
                                    updateTask(task.id, { name: e.target.value })
                                  }
                                  aria-label="Edit task name"
                                  className="w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-foreground"
                                />
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => deleteTask(task.id)}
                                  aria-label={`Delete ${task.name}`}
                                  className="text-muted-foreground hover:bg-missing-bg hover:text-missing-text"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </Button>
                              </div>

                              <textarea
                                rows={2}
                                value={task.description}
                                onChange={(e) =>
                                  updateTask(task.id, { description: e.target.value })
                                }
                                aria-label="Edit task description"
                                className="w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-foreground"
                              />

                              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                <label className="block">
                                  <span className="text-[11px] text-muted-foreground">
                                    Optimistic (O)
                                  </span>
                                  <input
                                    type="number"
                                    min={0.5}
                                    step={0.5}
                                    value={task.optimisticHours}
                                    onChange={(e) =>
                                      updateTask(task.id, {
                                        optimisticHours: Number(e.target.value),
                                      })
                                    }
                                    className="mt-0.5 h-8 w-full rounded-md border border-border bg-surface px-2 text-xs tabular-nums"
                                  />
                                </label>
                                <label className="block">
                                  <span className="text-[11px] text-muted-foreground">
                                    Most likely (M)
                                  </span>
                                  <input
                                    type="number"
                                    min={0.5}
                                    step={0.5}
                                    value={task.mostLikelyHours}
                                    onChange={(e) =>
                                      updateTask(task.id, {
                                        mostLikelyHours: Number(e.target.value),
                                      })
                                    }
                                    className="mt-0.5 h-8 w-full rounded-md border border-border bg-surface px-2 text-xs tabular-nums"
                                  />
                                </label>
                                <label className="block">
                                  <span className="text-[11px] text-muted-foreground">
                                    Pessimistic (P)
                                  </span>
                                  <input
                                    type="number"
                                    min={0.5}
                                    step={0.5}
                                    value={task.pessimisticHours}
                                    onChange={(e) =>
                                      updateTask(task.id, {
                                        pessimisticHours: Number(e.target.value),
                                      })
                                    }
                                    className="mt-0.5 h-8 w-full rounded-md border border-border bg-surface px-2 text-xs tabular-nums"
                                  />
                                </label>
                                <div>
                                  <span className="text-[11px] text-muted-foreground">
                                    PERT (E)
                                  </span>
                                  <div className="mt-0.5 flex h-8 items-center rounded-md border border-border bg-surface px-2 text-xs font-semibold tabular-nums">
                                    {round2(exactExpected)} hrs
                                  </div>
                                </div>
                              </div>

                              <p className="text-[11px] text-muted-foreground">
                                <strong>Linked requirements:</strong>{" "}
                                {task.linkedRequirementIds.join(", ") || "Prerequisite"}
                              </p>

                              <div>
                                <span className="text-[11px] text-muted-foreground">
                                  Assumptions (one per line)
                                </span>
                                <textarea
                                  rows={2}
                                  value={task.assumptions.join("\n")}
                                  onChange={(e) =>
                                    updateTask(task.id, {
                                      assumptions: e.target.value
                                        .split("\n")
                                        .map((line) => line.trim())
                                        .filter(Boolean),
                                    })
                                  }
                                  className="mt-0.5 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs"
                                />
                              </div>
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            ) : null}
          </div>

          {/* COLLAPSED EXTERNAL EXPENSES */}
          <div className="border-t border-border pt-3">
            <button
              type="button"
              onClick={() => setShowExpenses((prev) => !prev)}
              className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
              aria-expanded={showExpenses}
            >
              {showExpenses ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              External expenses (separate from labour)
              {estimate.externalExpenses.length > 0 && summary
                ? ` — ${formatMoney(summary.externalExpensesTotal, estimate.currency)}`
                : ""}
            </button>
            {showExpenses ? (
              <div className="mt-3 space-y-2.5">
                {estimate.externalExpenses.length > 0 ? (
                  <ul className="divide-y divide-border rounded-md border border-border">
                    {estimate.externalExpenses.map((exp) => (
                      <li
                        key={exp.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <span>{exp.name}</span>
                        <div className="flex items-center gap-2">
                          <span className="font-medium tabular-nums">
                            {formatMoney(exp.amount, estimate.currency)}
                          </span>
                          <button
                            type="button"
                            onClick={() => deleteExternalExpense(exp.id)}
                            className="cursor-pointer text-muted-foreground hover:text-missing-text"
                            aria-label={`Remove ${exp.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div className="grid gap-2 sm:grid-cols-12">
                  <input
                    type="text"
                    placeholder="e.g. Domain registration (1 year)"
                    value={expenseName}
                    onChange={(e) => setExpenseName(e.target.value)}
                    className="h-8 rounded-md border border-border bg-surface px-2.5 text-xs sm:col-span-6"
                  />
                  <input
                    type="number"
                    min={1}
                    placeholder={`Amount (${CURRENCY_SYMBOL[estimate.currency]})`}
                    value={expenseAmount}
                    onChange={(e) => setExpenseAmount(e.target.value)}
                    className="h-8 rounded-md border border-border bg-surface px-2.5 text-xs sm:col-span-3"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={addExternalExpense}
                    className="h-8 sm:col-span-3"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add expense
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
