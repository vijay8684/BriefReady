"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Layers,
  Loader2,
  Palette,
  Plus,
  RefreshCw,
  Trash2,
  Wrench,
} from "lucide-react";
import type { ApiResponse, BriefAnalysisResult } from "@/types";
import type {
  ExecutionStepItem,
  ExecutionTaskStatus,
  ProjectExecutionPlan,
  ProposalApprovalStatus,
} from "@/features/execution-plan/types/plan";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { createId } from "@/lib/utils/id";

interface ProjectExecutionPlanPanelProps {
  analysis: BriefAnalysisResult;
  plan: ProjectExecutionPlan | null;
  onChange: (plan: ProjectExecutionPlan | null) => void;
}

const STATUS_BADGE: Record<
  ExecutionTaskStatus,
  "outline" | "accent" | "confirmed" | "missing"
> = {
  not_started: "outline",
  in_progress: "accent",
  completed: "confirmed",
  blocked: "missing",
};

const APPROVAL_LABEL: Record<ProposalApprovalStatus, string> = {
  client_specified: "Client specified",
  pending_approval: "AI-proposed — review",
  approved: "Approved",
  rejected: "Rejected",
};

export function ProjectExecutionPlanPanel({
  analysis,
  plan,
  onChange,
}: ProjectExecutionPlanPanelProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  function toggleExpand(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleGenerate() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/execution-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectTitle: analysis.projectTitle,
          summary: analysis.summary,
          originalRequest: analysis.originalRequest,
          confirmedRequirements: analysis.confirmedRequirements,
          unclearRequirements: analysis.unclearRequirements,
          missingDecisions: analysis.missingDecisions.map((m) => ({
            id: m.id,
            topic: m.topic,
            description: m.description,
            impact: m.impact,
          })),
          deliverables: analysis.deliverables.map((d) => ({
            id: d.id,
            title: d.title,
            description: d.description,
            status: d.status,
            linkedRequirementIds: d.linkedRequirementIds,
          })),
        }),
      });
      const payload = (await res.json()) as ApiResponse<ProjectExecutionPlan>;
      if (!res.ok || !payload.ok) {
        setError(
          payload.ok
            ? "Could not generate the execution plan."
            : payload.error.message
        );
        return;
      }
      onChange(payload.data);
      setExpandedIds(new Set(payload.data.steps.slice(0, 2).map((s) => s.id)));
    } catch {
      setError("Could not reach the execution plan service. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function updateStep(stepId: string, patch: Partial<ExecutionStepItem>) {
    if (!plan) return;
    onChange({
      ...plan,
      steps: plan.steps.map((s) => (s.id === stepId ? { ...s, ...patch } : s)),
    });
  }

  function moveStep(index: number, direction: -1 | 1) {
    if (!plan) return;
    const target = index + direction;
    if (target < 0 || target >= plan.steps.length) return;
    const copy = [...plan.steps];
    const [moved] = copy.splice(index, 1);
    if (!moved) return;
    copy.splice(target, 0, moved);
    onChange({
      ...plan,
      steps: copy.map((step, i) => ({ ...step, stepNumber: i + 1 })),
    });
  }

  function addTask() {
    if (!plan) return;
    const newStep: ExecutionStepItem = {
      id: createId("task"),
      stepNumber: plan.steps.length + 1,
      phase: "Core feature implementation",
      title: "Custom implementation task",
      whatToDo: "Describe the concrete development steps for this task.",
      whyNecessary: "Added manually during freelancer planning.",
      toolsAndTech: [],
      origin: "recommendation",
      linkedRequirementIds: [],
      dependencies: [],
      expectedOutput: "Completed and verified deliverable.",
      completionCriteria: "Task reviewed and tested locally.",
      recommendedTests: [],
      risksOrDecisions: [],
      blockedByPendingDecision: false,
      status: "not_started",
      optimisticHours: 2,
      mostLikelyHours: 4,
      pessimisticHours: 6,
    };
    onChange({ ...plan, steps: [...plan.steps, newStep] });
    setExpandedIds((prev) => new Set(prev).add(newStep.id));
  }

  function deleteTask(stepId: string) {
    if (!plan) return;
    const nextSteps = plan.steps
      .filter((s) => s.id !== stepId)
      .map((s, idx) => ({
        ...s,
        stepNumber: idx + 1,
        dependencies: s.dependencies.filter((d) => d !== stepId),
      }));
    onChange({ ...plan, steps: nextSteps });
  }

  function setTechApproval(techId: string, approvalStatus: ProposalApprovalStatus) {
    if (!plan) return;
    onChange({
      ...plan,
      techStack: plan.techStack.map((t) =>
        t.id === techId ? { ...t, approvalStatus } : t
      ),
    });
  }

  function setDesignApproval(approvalStatus: ProposalApprovalStatus) {
    if (!plan) return;
    onChange({
      ...plan,
      designDirection: { ...plan.designDirection, approvalStatus },
    });
  }

  return (
    <section
      aria-labelledby="execution-plan-heading"
      className="rounded-lg border border-border bg-surface p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-2.5">
          <Layers className="h-5 w-5 text-primary" aria-hidden="true" />
          <div>
            <h3
              id="execution-plan-heading"
              className="text-base font-semibold text-foreground"
            >
              Project Execution Plan
            </h3>
            <p className="text-xs text-muted-foreground">
              Tailored, step-by-step engineering roadmap ordered by dependencies.
              Shared task IDs connect directly to Step 5 PERT estimates.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {plan ? (
            <Button variant="secondary" size="sm" onClick={addTask}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add task
            </Button>
          ) : null}
          <Button
            size="sm"
            variant={plan ? "secondary" : "default"}
            onClick={handleGenerate}
            disabled={loading}
          >
            {loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Building plan...
              </>
            ) : plan ? (
              <>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Regenerate plan
              </>
            ) : (
              <>
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                Generate execution plan
              </>
            )}
          </Button>
        </div>
      </div>

      {plan?.isStale ? (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-md border border-unclear-border bg-unclear-bg px-3.5 py-2.5 text-xs text-unclear-text"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            <strong>Plan may be outdated:</strong>{" "}
            {plan.staleReason ??
              "Linked confirmed requirements changed since this plan was generated."}
          </span>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="mt-3 text-xs font-medium text-missing-text">
          {error}
        </p>
      ) : null}

      {!plan ? (
        <div className="mt-4 rounded-md border border-dashed border-border bg-background px-4 py-8 text-center text-sm text-muted-foreground">
          Click <strong>Generate execution plan</strong> to create a tailored
          development sequence, technology stack recommendation, UI/UX direction, and
          traceable engineering checklist for <strong>{analysis.projectTitle}</strong>.
        </div>
      ) : (
        <div className="mt-5 space-y-8">
          {/* Overview */}
          <div className="rounded-md bg-background px-4 py-3 text-sm text-slate-700">
            <span className="font-semibold text-foreground">{plan.projectType}:</span>{" "}
            {plan.overview}
          </div>

          {/* Tech Stack Recommendations */}
          <div>
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-primary" aria-hidden="true" />
              <h4 className="text-sm font-semibold text-foreground">
                Technology stack recommendations
              </h4>
            </div>
            <div className="mt-3 divide-y divide-border rounded-md border border-border">
              {plan.techStack.map((tech) => (
                <div
                  key={tech.id}
                  className="flex flex-col gap-2 p-3.5 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {tech.layer}
                      </span>
                      <span className="text-sm font-semibold text-foreground">
                        {tech.recommended}
                      </span>
                      <Badge
                        variant={
                          tech.source === "client_specified" ||
                          tech.approvalStatus === "approved"
                            ? "confirmed"
                            : tech.approvalStatus === "rejected"
                              ? "missing"
                              : "unclear"
                        }
                      >
                        {APPROVAL_LABEL[tech.approvalStatus]}
                      </Badge>
                    </div>
                    <p className="text-xs leading-5 text-muted-foreground">
                      {tech.rationale}
                    </p>
                    {tech.quote ? (
                      <p className="text-xs italic text-slate-600">
                        Source quote: &ldquo;{tech.quote}&rdquo;
                      </p>
                    ) : null}
                    {tech.alternatives && tech.alternatives.length > 0 ? (
                      <p className="text-[11px] text-muted-foreground">
                        Alternatives: {tech.alternatives.join(", ")}
                      </p>
                    ) : null}
                  </div>
                  {tech.source === "ai_proposed" ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        size="sm"
                        variant={tech.approvalStatus === "approved" ? "default" : "secondary"}
                        onClick={() => setTechApproval(tech.id, "approved")}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant={tech.approvalStatus === "rejected" ? "destructive" : "ghost"}
                        onClick={() => setTechApproval(tech.id, "rejected")}
                      >
                        Reject
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </div>

          {/* UI/UX & Theme Direction */}
          <div className="rounded-md border border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Palette className="h-4 w-4 text-primary" aria-hidden="true" />
                <h4 className="text-sm font-semibold text-foreground">
                  UI/UX &amp; theme direction
                </h4>
                <Badge
                  variant={
                    plan.designDirection.status === "client_specified" ||
                    plan.designDirection.approvalStatus === "approved"
                      ? "confirmed"
                      : plan.designDirection.approvalStatus === "rejected"
                        ? "missing"
                        : "unclear"
                  }
                >
                  {plan.designDirection.status === "client_specified"
                    ? "Client specified"
                    : APPROVAL_LABEL[plan.designDirection.approvalStatus]}
                </Badge>
              </div>
              {plan.designDirection.status === "open_decision" ? (
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant={
                      plan.designDirection.approvalStatus === "approved"
                        ? "default"
                        : "secondary"
                    }
                    onClick={() => setDesignApproval("approved")}
                  >
                    Approve proposal
                  </Button>
                  <Button
                    size="sm"
                    variant={
                      plan.designDirection.approvalStatus === "rejected"
                        ? "destructive"
                        : "ghost"
                    }
                    onClick={() => setDesignApproval("rejected")}
                  >
                    Needs revision
                  </Button>
                </div>
              ) : null}
            </div>

            {plan.designDirection.clientPreferences.length > 0 ? (
              <ul className="mt-3 space-y-1 text-xs text-slate-700">
                {plan.designDirection.clientPreferences.map((pref, i) => (
                  <li key={`${pref.aspect}-${i}`}>
                    <span className="font-semibold text-foreground">{pref.aspect}:</span>{" "}
                    {pref.value}
                    {pref.quote ? (
                      <span className="italic text-muted-foreground">
                        {" "}
                        (&ldquo;{pref.quote}&rdquo;)
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <span className="font-medium text-foreground">Mood:</span>{" "}
                <span className="text-muted-foreground">
                  {plan.designDirection.proposedDirection.mood}
                </span>
              </div>
              <div>
                <span className="font-medium text-foreground">Colours:</span>{" "}
                <span className="text-muted-foreground">
                  {plan.designDirection.proposedDirection.colors}
                </span>
              </div>
              <div>
                <span className="font-medium text-foreground">Typography:</span>{" "}
                <span className="text-muted-foreground">
                  {plan.designDirection.proposedDirection.typography}
                </span>
              </div>
              <div>
                <span className="font-medium text-foreground">Layout:</span>{" "}
                <span className="text-muted-foreground">
                  {plan.designDirection.proposedDirection.layout}
                </span>
              </div>
              <div>
                <span className="font-medium text-foreground">Spacing:</span>{" "}
                <span className="text-muted-foreground">
                  {plan.designDirection.proposedDirection.spacing}
                </span>
              </div>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {plan.designDirection.rationale}
            </p>
          </div>

          {/* Numbered Execution Steps (expandable progressive disclosure) */}
          <div>
            <h4 className="mb-3 text-sm font-semibold text-foreground">
              Development sequence ({plan.steps.length} steps)
            </h4>
            <ol className="divide-y divide-border rounded-md border border-border">
              {plan.steps.map((step, index) => {
                const isExpanded = expandedIds.has(step.id);
                return (
                  <li key={step.id} className="p-4">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm bg-surface-subtle text-xs font-semibold tabular-nums text-foreground">
                          {step.stepNumber}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleExpand(step.id)}
                              className="cursor-pointer text-left text-sm font-semibold text-foreground hover:text-primary"
                            >
                              {step.title}
                            </button>
                            <Badge variant="outline">{step.phase}</Badge>
                            <Badge variant={STATUS_BADGE[step.status]}>
                              {step.status.replace("_", " ")}
                            </Badge>
                            <Badge variant="outline">{step.origin}</Badge>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                            <span>ID: {step.id}</span>
                            {step.linkedRequirementIds.length > 0 ? (
                              <span>
                                &middot; Reqs: {step.linkedRequirementIds.join(", ")}
                              </span>
                            ) : null}
                            {step.dependencies.length > 0 ? (
                              <span>
                                &middot; Depends on: {step.dependencies.join(", ")}
                              </span>
                            ) : null}
                            {step.mostLikelyHours ? (
                              <span>&middot; ~{step.mostLikelyHours}h likely</span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1 self-end sm:self-start">
                        <select
                          value={step.status}
                          onChange={(e) =>
                            updateStep(step.id, {
                              status: e.target.value as ExecutionTaskStatus,
                            })
                          }
                          aria-label={`Status for ${step.title}`}
                          className="h-8 rounded-md border border-border bg-background px-2 text-xs"
                        >
                          <option value="not_started">Not started</option>
                          <option value="in_progress">In progress</option>
                          <option value="completed">Completed</option>
                          <option value="blocked">Blocked</option>
                        </select>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => moveStep(index, -1)}
                          disabled={index === 0}
                          aria-label={`Move ${step.title} up`}
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => moveStep(index, 1)}
                          disabled={index === plan.steps.length - 1}
                          aria-label={`Move ${step.title} down`}
                        >
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => toggleExpand(step.id)}
                          aria-label={isExpanded ? "Collapse step" : "Expand step"}
                        >
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-4 w-4" aria-hidden="true" />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => deleteTask(step.id)}
                          aria-label={`Delete ${step.title}`}
                          className="text-muted-foreground hover:bg-missing-bg hover:text-missing-text"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>

                    {isExpanded ? (
                      <div className="mt-4 space-y-3 border-t border-border pt-4 text-xs">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block font-medium text-foreground">
                              Task title
                            </label>
                            <input
                              type="text"
                              value={step.title}
                              onChange={(e) =>
                                updateStep(step.id, { title: e.target.value })
                              }
                              className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block font-medium text-foreground">
                              Tools / tech
                            </label>
                            <p className="rounded-md bg-background px-2.5 py-1.5 text-slate-700">
                              {step.toolsAndTech.join(", ") || "—"}
                            </p>
                          </div>
                        </div>

                        <div>
                          <label className="mb-1 block font-medium text-foreground">
                            What to do
                          </label>
                          <textarea
                            rows={2}
                            value={step.whatToDo}
                            onChange={(e) =>
                              updateStep(step.id, { whatToDo: e.target.value })
                            }
                            className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs leading-5 text-slate-700"
                          />
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <span className="font-medium text-foreground">
                              Why it is necessary:
                            </span>
                            <p className="mt-0.5 text-slate-700">{step.whyNecessary}</p>
                          </div>
                          <div>
                            <span className="font-medium text-foreground">
                              Expected output:
                            </span>
                            <p className="mt-0.5 text-slate-700">{step.expectedOutput}</p>
                          </div>
                        </div>

                        <div>
                          <span className="font-medium text-foreground">
                            Completion criteria:
                          </span>
                          <p className="mt-0.5 text-slate-700">
                            {step.completionCriteria}
                          </p>
                        </div>

                        {step.recommendedTests.length > 0 ? (
                          <div>
                            <span className="font-medium text-foreground">
                              Recommended tests:
                            </span>
                            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-700">
                              {step.recommendedTests.map((t, i) => (
                                <li key={i}>{t}</li>
                              ))}
                            </ul>
                          </div>
                        ) : null}

                        {step.risksOrDecisions.length > 0 ? (
                          <div className="rounded-md border border-unclear-border bg-unclear-bg px-3 py-2 text-unclear-text">
                            <span className="font-semibold">
                              Risks / decisions to review:
                            </span>{" "}
                            {step.risksOrDecisions.join("; ")}
                          </div>
                        ) : null}

                        <div>
                          <label className="mb-1 block font-medium text-foreground">
                            Implementation notes
                          </label>
                          <textarea
                            rows={1}
                            value={step.notes ?? ""}
                            onChange={(e) =>
                              updateStep(step.id, { notes: e.target.value })
                            }
                            placeholder="Add personal notes or decisions..."
                            className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                          />
                        </div>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Applicable Engineering Practices */}
          {plan.engineeringPractices.length > 0 ? (
            <div className="border-t border-border pt-4">
              <h4 className="text-sm font-semibold text-foreground">
                Applicable engineering practices
              </h4>
              <ul className="mt-2.5 grid gap-2 text-xs sm:grid-cols-2">
                {plan.engineeringPractices.map((item, i) => (
                  <li
                    key={`${item.practice}-${i}`}
                    className="rounded-md bg-background px-3 py-2"
                  >
                    <span className="font-semibold text-foreground">
                      {item.practice}
                    </span>{" "}
                    <span className="text-muted-foreground">
                      ({item.appliesToPhase})
                    </span>
                    <p className="mt-0.5 text-slate-700">{item.rationale}</p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
