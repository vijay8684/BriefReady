"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calculator,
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ProjectExecutionPlan } from "@/features/execution-plan/types/plan";
import {
  CURRENCY_SYMBOL,
  buildEstimateFromExecutionPlan,
  calculateEstimateSummary,
  formatMoney,
  validateTaskHours,
} from "@/lib/utils/pert";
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
  const [expenseName, setExpenseName] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");

  const verifiedConfirmed = useMemo(
    () =>
      analysis.confirmedRequirements.filter(
        (req) =>
          req.classification === "confirmed" &&
          !req.evidenceStale &&
          req.evidence.sourceSpan.verified &&
          req.evidence.semanticSupport.status === "supported"
      ),
    [analysis.confirmedRequirements]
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
      // Preserve previously entered rate/currency/contingency/expenses when regenerating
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

  function updateTask(taskId: string, patch: Partial<EstimateTask>) {
    if (!estimate) return;
    onChange({
      ...estimate,
      tasks: estimate.tasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t)),
    });
  }

  function addTask() {
    if (!estimate) return;
    const defaultReq = verifiedConfirmed[0]?.id ?? analysis.confirmedRequirements[0]?.id ?? "";
    if (!defaultReq) return;
    onChange({
      ...estimate,
      tasks: [
        ...estimate.tasks,
        {
          id: createId("task"),
          name: "New task",
          description: "Describe the work required for this confirmed scope item.",
          linkedRequirementIds: [defaultReq],
          optimisticHours: 2,
          mostLikelyHours: 4,
          pessimisticHours: 6,
          assumptions: [],
          dependencies: [],
        },
      ],
    });
  }

  function deleteTask(taskId: string) {
    if (!estimate) return;
    onChange({
      ...estimate,
      tasks: estimate.tasks.filter((t) => t.id !== taskId),
    });
  }

  function addExpense() {
    if (!estimate) return;
    const amount = Number(expenseAmount);
    if (!expenseName.trim() || !Number.isFinite(amount) || amount <= 0) return;
    const item: ExternalExpenseItem = {
      id: createId("exp"),
      name: expenseName.trim(),
      amount: Math.round(amount * 100) / 100,
    };
    onChange({
      ...estimate,
      externalExpenses: [...estimate.externalExpenses, item],
    });
    setExpenseName("");
    setExpenseAmount("");
  }

  function deleteExpense(expenseId: string) {
    if (!estimate) return;
    onChange({
      ...estimate,
      externalExpenses: estimate.externalExpenses.filter((e) => e.id !== expenseId),
    });
  }

  const invalidTaskErrors = useMemo(() => {
    if (!estimate) return new Map<string, string>();
    const errors = new Map<string, string>();
    for (const task of estimate.tasks) {
      const msg = validateTaskHours(
        task.optimisticHours,
        task.mostLikelyHours,
        task.pessimisticHours
      );
      if (msg) errors.set(task.id, msg);
    }
    return errors;
  }, [estimate]);

  return (
    <section
      id="section-estimate"
      aria-labelledby="estimate-heading"
      className="scroll-mt-24 rounded-lg border border-border bg-surface p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-2.5">
          <Calculator className="h-5 w-5 text-primary" aria-hidden="true" />
          <div>
            <h3 id="estimate-heading" className="text-base font-semibold text-foreground">
              Preliminary Project Estimate
            </h3>
            <p className="text-xs text-muted-foreground">
              AI-suggested preliminary estimate &mdash; review and edit before sharing.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {executionPlan && executionPlan.steps.length > 0 ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                onChange(buildEstimateFromExecutionPlan(executionPlan, estimate))
              }
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Sync from Execution Plan
            </Button>
          ) : null}
          <Button
            size="sm"
            variant={estimate ? "secondary" : "default"}
            onClick={handleGenerateEstimate}
            disabled={loading || verifiedConfirmed.length === 0}
          >
            {loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Generating...
              </>
            ) : estimate ? (
              <>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Regenerate WBS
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

      {/* Transparency notice */}
      <div className="mt-4 rounded-md border border-border bg-background px-4 py-3 text-xs leading-5 text-muted-foreground">
        <span className="font-semibold text-foreground">Scope &amp; exclusions:</span>{" "}
        Uses only evidence-verified Confirmed scope ({verifiedConfirmed.length}{" "}
        {verifiedConfirmed.length === 1 ? "requirement" : "requirements"}). Unclear
        requirements ({analysis.unclearRequirements.length}) and missing decisions (
        {analysis.missingDecisions.length}) are excluded. Effort is measured in
        person-hours, not calendar duration. External expenses are tracked separately.
        This is not a guaranteed quotation.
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
              "One or more linked Confirmed requirements changed after this estimate was generated."}
          </span>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="mt-3 text-xs font-medium text-missing-text">
          {error}
        </p>
      ) : null}

      {verifiedConfirmed.length === 0 ? (
        <div className="mt-4 rounded-md border border-dashed border-border bg-background px-4 py-6 text-sm text-muted-foreground">
          <p className="font-medium text-foreground">
            Insufficient evidence-verified scope for a reliable estimate.
          </p>
          <p className="mt-1 text-xs leading-5">
            Clarify the pending items below before estimating effort or pricing so no
            unverified assumptions are priced as approved work:
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
            {analysis.unclearRequirements.slice(0, 4).map((r) => (
              <li key={r.id}>Unclear: {r.title}</li>
            ))}
            {analysis.missingDecisions.slice(0, 4).map((m) => (
              <li key={m.id}>Missing decision: {m.topic}</li>
            ))}
          </ul>
        </div>
      ) : !estimate ? (
        <div className="mt-4 rounded-md border border-dashed border-border bg-background px-4 py-6 text-center text-sm text-muted-foreground">
          Click <strong>Generate estimate</strong> to build an editable PERT task
          breakdown ({verifiedConfirmed.length} verified Confirmed{" "}
          {verifiedConfirmed.length === 1 ? "requirement" : "requirements"}).
        </div>
      ) : (
        <div className="mt-5 space-y-6">
          {/* Rate, currency & contingency controls */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Currency
              </label>
              <select
                value={estimate.currency}
                onChange={(e) =>
                  onChange({
                    ...estimate,
                    currency: e.target.value as EstimateCurrency,
                  })
                }
                aria-label="Estimate currency"
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
              >
                {CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code} ({CURRENCY_SYMBOL[code]})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Hourly rate ({CURRENCY_SYMBOL[estimate.currency]})
              </label>
              <input
                type="number"
                min={0}
                step="any"
                placeholder="Enter your hourly rate"
                value={estimate.hourlyRate ?? ""}
                onChange={(e) => {
                  const val = e.target.value.trim();
                  onChange({
                    ...estimate,
                    hourlyRate: val === "" ? null : Number(val),
                  });
                }}
                aria-label="Hourly rate"
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Contingency (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step={1}
                value={estimate.contingencyPercent}
                onChange={(e) =>
                  onChange({
                    ...estimate,
                    contingencyPercent: Math.max(
                      0,
                      Math.min(100, Number(e.target.value) || 0)
                    ),
                  })
                }
                aria-label="Contingency percentage"
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
              />
            </div>
          </div>

          {/* Editable PERT task breakdown */}
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-foreground">
                Work breakdown &amp; PERT hours
              </h4>
              <Button variant="secondary" size="sm" onClick={addTask}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add task
              </Button>
            </div>

            <div className="divide-y divide-border rounded-md border border-border">
              {estimate.tasks.map((task) => {
                const expected = summary?.taskExpectedHours[task.id] ?? 0;
                const taskError = invalidTaskErrors.get(task.id);
                return (
                  <div key={task.id} className="space-y-3 p-4">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1 space-y-2">
                        <input
                          type="text"
                          value={task.name}
                          onChange={(e) => updateTask(task.id, { name: e.target.value })}
                          aria-label={`Task name for ${task.id}`}
                          className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm font-semibold text-foreground"
                        />
                        <textarea
                          rows={2}
                          value={task.description}
                          onChange={(e) =>
                            updateTask(task.id, { description: e.target.value })
                          }
                          aria-label={`Task description for ${task.id}`}
                          className="w-full resize-y rounded-md border border-border bg-background px-2.5 py-1.5 text-xs leading-5 text-slate-700"
                        />
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => deleteTask(task.id)}
                        aria-label={`Delete task ${task.name}`}
                        className="shrink-0 self-end text-muted-foreground hover:bg-missing-bg hover:text-missing-text sm:self-start"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                          Optimistic (O)
                        </label>
                        <input
                          type="number"
                          min={0.25}
                          step={0.5}
                          value={task.optimisticHours}
                          onChange={(e) =>
                            updateTask(task.id, {
                              optimisticHours: Number(e.target.value),
                            })
                          }
                          aria-label={`Optimistic hours for ${task.name}`}
                          className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                          Most likely (M)
                        </label>
                        <input
                          type="number"
                          min={0.25}
                          step={0.5}
                          value={task.mostLikelyHours}
                          onChange={(e) =>
                            updateTask(task.id, {
                              mostLikelyHours: Number(e.target.value),
                            })
                          }
                          aria-label={`Most likely hours for ${task.name}`}
                          className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                          Pessimistic (P)
                        </label>
                        <input
                          type="number"
                          min={0.25}
                          step={0.5}
                          value={task.pessimisticHours}
                          onChange={(e) =>
                            updateTask(task.id, {
                              pessimisticHours: Number(e.target.value),
                            })
                          }
                          aria-label={`Pessimistic hours for ${task.name}`}
                          className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm tabular-nums"
                        />
                      </div>
                      <div>
                        <span className="mb-1 block text-[11px] font-medium text-muted-foreground">
                          Expected (E)
                        </span>
                        <div className="rounded-md border border-border bg-surface-subtle px-2.5 py-1.5 text-sm font-semibold tabular-nums text-foreground">
                          {expected} hrs
                        </div>
                      </div>
                    </div>

                    {taskError ? (
                      <p role="alert" className="text-xs font-medium text-missing-text">
                        {taskError}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-muted-foreground">Linked:</span>
                      {task.linkedRequirementIds.map((reqId) => (
                        <Badge key={reqId} variant="confirmed">
                          {reqId}
                        </Badge>
                      ))}
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                        Assumptions (one per line)
                      </label>
                      <textarea
                        rows={1}
                        value={task.assumptions.join("\n")}
                        onChange={(e) =>
                          updateTask(task.id, {
                            assumptions: e.target.value
                              .split("\n")
                              .map((line) => line.trim())
                              .filter(Boolean),
                          })
                        }
                        placeholder="Add task assumptions..."
                        className="w-full rounded-md border border-border bg-background px-2.5 py-1 text-xs text-slate-700"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* PERT & Cost summary */}
          {summary ? (
            <div className="grid gap-3 border-t border-border pt-5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-md border border-border bg-background p-3.5">
                <p className="text-xs text-muted-foreground">Total effort (O / E / P)</p>
                <p className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                  {summary.totalOptimisticHours}h / {summary.totalExpectedHours}h /{" "}
                  {summary.totalPessimisticHours}h
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  E = (O + 4M + P) / 6 person-hours
                </p>
              </div>
              <div className="rounded-md border border-border bg-background p-3.5">
                <p className="text-xs text-muted-foreground">Expected labour cost</p>
                <p className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                  {summary.expectedLabourCost !== null
                    ? formatMoney(summary.expectedLabourCost, estimate.currency)
                    : "Enter hourly rate"}
                </p>
                {summary.optimisticLabourCost !== null &&
                summary.pessimisticLabourCost !== null ? (
                  <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
                    Range: {formatMoney(summary.optimisticLabourCost, estimate.currency)}{" "}
                    &ndash; {formatMoney(summary.pessimisticLabourCost, estimate.currency)}
                  </p>
                ) : null}
              </div>
              <div className="rounded-md border border-border bg-background p-3.5">
                <p className="text-xs text-muted-foreground">
                  Contingency ({estimate.contingencyPercent}%)
                </p>
                <p className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                  {summary.contingencyAmount !== null
                    ? formatMoney(summary.contingencyAmount, estimate.currency)
                    : "—"}
                </p>
              </div>
              <div className="rounded-md border border-indigo-200 bg-primary-soft/50 p-3.5">
                <p className="text-xs font-medium text-primary">
                  Suggested planning budget
                </p>
                <p className="mt-1 text-base font-semibold tabular-nums text-foreground">
                  {summary.suggestedPlanningBudget !== null
                    ? formatMoney(summary.suggestedPlanningBudget, estimate.currency)
                    : "—"}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Excludes external expenses
                </p>
              </div>
            </div>
          ) : null}

          {/* External expenses kept strictly separate */}
          <div className="border-t border-border pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-foreground">
                External expenses (separate from labour)
              </h4>
              {summary && summary.externalExpensesTotal > 0 ? (
                <span className="text-xs font-medium tabular-nums text-foreground">
                  Total: {formatMoney(summary.externalExpensesTotal, estimate.currency)}
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Domain, hosting, APIs, or paid services entered manually. Not included in
              labour cost or contingency.
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                placeholder="e.g. Domain registration (1 year)"
                value={expenseName}
                onChange={(e) => setExpenseName(e.target.value)}
                aria-label="External expense name"
                className="flex-1 rounded-md border border-border bg-background px-3 py-1.5 text-sm"
              />
              <input
                type="number"
                min={1}
                placeholder={`Amount (${CURRENCY_SYMBOL[estimate.currency]})`}
                value={expenseAmount}
                onChange={(e) => setExpenseAmount(e.target.value)}
                aria-label="External expense amount"
                className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm sm:w-40"
              />
              <Button variant="secondary" size="sm" onClick={addExpense}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add expense
              </Button>
            </div>
            {estimate.externalExpenses.length > 0 ? (
              <ul className="mt-3 divide-y divide-border rounded-md border border-border">
                {estimate.externalExpenses.map((exp) => (
                  <li
                    key={exp.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                  >
                    <span className="text-foreground">{exp.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-medium tabular-nums text-foreground">
                        {formatMoney(exp.amount, estimate.currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => deleteExpense(exp.id)}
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
          </div>
        </div>
      )}
    </section>
  );
}
