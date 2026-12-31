"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import {
  AlertOctagon,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  FileDown,
  Info,
  Loader2,
  Pencil,
  X,
} from "lucide-react";
import type {
  BriefAnalysisResult,
  ClientQuestionItem,
  DeliverableItem,
  MissingDecisionItem,
  OwnerShareStatus,
  ProjectEstimate,
  RequirementItem,
} from "@/types";
import type {
  ProjectExecutionPlan,
  ScopeApprovalRecord,
  ScopeDecision,
  WorkflowStepId,
} from "@/features/execution-plan/types/plan";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/shared/CopyButton";
import {
  WorkflowStepNavigator,
  type WorkflowStepDefinition,
} from "@/components/results/WorkflowStepNavigator";
import { ConfirmedRequirements } from "@/components/results/ConfirmedRequirements";
import { UnclearRequirements } from "@/components/results/UnclearRequirements";
import { MissingDecisions } from "@/components/results/MissingDecisions";
import { DeliverablesList } from "@/components/results/DeliverablesList";
import { ClientQuestions } from "@/components/results/ClientQuestions";
import { ScopeConfirmationPanel } from "@/components/results/ScopeConfirmationPanel";
import { ClientReviewPanel } from "@/components/review/ClientReviewPanel";
import { ProjectExecutionPlanPanel } from "@/features/execution-plan/components/ProjectExecutionPlanPanel";
import { PreliminaryEstimate } from "@/features/estimation/components/PreliminaryEstimate";
import { formatCompleteBrief } from "@/lib/utils/format-brief";
import { downloadBriefPdf } from "@/lib/pdf/download-pdf";
import {
  buildEstimateFromExecutionPlan,
  checkEstimateStaleness,
} from "@/lib/utils/pert";
import type { UpdateProjectPayload } from "@/features/projects/types/project";
import { inferRequirementKind, isBuildScopeKind } from "@/lib/utils/requirement-kind";

interface InitialProjectState {
  scopeApprovals?: Record<string, ScopeApprovalRecord>;
  executionPlan?: ProjectExecutionPlan | null;
  estimate?: ProjectEstimate | null;
  activeStep?: WorkflowStepId;
  hasExported?: boolean;
  shareId?: string | null;
  sharePublicUrl?: string | null;
  shareStatus?: OwnerShareStatus | null;
}

interface AnalysisResultsProps {
  analysis: BriefAnalysisResult;
  onChange: (updated: BriefAnalysisResult) => void;
  projectId?: string | null;
  initialProjectState?: InitialProjectState;
  onProjectStateChange?: (patch: UpdateProjectPayload) => void;
}

const STEP_ORDER: WorkflowStepId[] = [
  "understand",
  "clarify",
  "scope",
  "plan",
  "estimate",
  "export",
];

export function AnalysisResults({
  analysis,
  onChange,
  projectId,
  initialProjectState,
  onProjectStateChange,
}: AnalysisResultsProps) {
  const [activeStep, setActiveStep] = useState<WorkflowStepId>(
    initialProjectState?.activeStep ?? "understand"
  );
  const [exportingPdf, setExportingPdf] = useState(false);
  const [hasExported, setHasExported] = useState(
    Boolean(initialProjectState?.hasExported)
  );
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [showGuidePreview, setShowGuidePreview] = useState(false);
  const [editingHeader, setEditingHeader] = useState(false);
  const [draftTitle, setDraftTitle] = useState(analysis.projectTitle);
  const [draftSummary, setDraftSummary] = useState(analysis.summary);
  const [estimate, setEstimate] = useState<ProjectEstimate | null>(
    initialProjectState?.estimate ?? null
  );
  const [executionPlan, setExecutionPlan] = useState<ProjectExecutionPlan | null>(
    initialProjectState?.executionPlan ?? null
  );
  const [scopeApprovals, setScopeApprovals] = useState<
    Record<string, ScopeApprovalRecord>
  >(initialProjectState?.scopeApprovals ?? {});
  const [shareStatus, setShareStatus] = useState<OwnerShareStatus | null>(
    initialProjectState?.shareStatus ?? null
  );
  const createShareTriggerRef = useRef<(() => void) | null>(null);

  const selectStep = (next: WorkflowStepId) => {
    setActiveStep(next);
    onProjectStateChange?.({ activeStep: next });
  };

  const syncDownstreamStaleness = useCallback(
    (nextConfirmed: RequirementItem[]) => {
      setExecutionPlan((prev) => {
        if (!prev) return null;
        const staleness = checkEstimateStaleness(
          prev.baselineConfirmedIds,
          prev.baselineRequirementHashes,
          nextConfirmed
        );
        if (
          prev.isStale === staleness.isStale &&
          prev.staleReason === staleness.reason
        ) {
          return prev;
        }
        return {
          ...prev,
          isStale: staleness.isStale,
          staleReason: staleness.reason,
        };
      });

      setEstimate((prev) => {
        if (!prev) return null;
        const staleness = checkEstimateStaleness(
          prev.baselineConfirmedIds,
          prev.baselineRequirementHashes,
          nextConfirmed
        );
        if (
          prev.isStale === staleness.isStale &&
          prev.staleReason === staleness.reason
        ) {
          return prev;
        }
        return {
          ...prev,
          isStale: staleness.isStale,
          staleReason: staleness.reason,
        };
      });
    },
    []
  );

  // When a user updates the execution plan, keep shared estimate task IDs/titles synced
  // without discarding any hours or rates the user already entered.
  function handleExecutionPlanChange(nextPlan: ProjectExecutionPlan | null) {
    setExecutionPlan(nextPlan);
    onProjectStateChange?.({ executionPlan: nextPlan });
    if (nextPlan && estimate) {
      const allowedBuildIds = new Set(
        analysis.confirmedRequirements
          .filter(
            (r) =>
              r.classification === "confirmed" &&
              !r.evidenceStale &&
              r.evidence.sourceSpan.verified &&
              r.evidence.semanticSupport.status === "supported" &&
              isBuildScopeKind(inferRequirementKind(r))
          )
          .map((r) => r.id)
      );
      const nextEst = buildEstimateFromExecutionPlan(
        nextPlan,
        estimate,
        allowedBuildIds
      );
      setEstimate(nextEst);
      onProjectStateChange?.({ estimate: nextEst });
    }
  }

  function handleSetScopeDecision(requirementId: string, decision: ScopeDecision) {
    setScopeApprovals((prev) => {
      const next = {
        ...prev,
        [requirementId]: {
          requirementId,
          decision,
          updatedAt: new Date().toISOString(),
        },
      };
      onProjectStateChange?.({ scopeApprovals: next });
      return next;
    });
  }

  function handleEstimateChange(nextEstimate: ProjectEstimate | null) {
    setEstimate(nextEstimate);
    onProjectStateChange?.({ estimate: nextEstimate });
  }

  async function handleDownloadPdf() {
    setExportingPdf(true);
    setPdfError(null);
    try {
      await downloadBriefPdf(analysis, {
        estimate,
        shareStatus,
        executionPlan,
        scopeApprovals,
      });
      setHasExported(true);
      onProjectStateChange?.({ hasExported: true });
    } catch {
      setPdfError("Could not generate the PDF file. Please try again.");
    } finally {
      setExportingPdf(false);
    }
  }

  function saveHeaderEdit() {
    if (!draftTitle.trim()) return;
    onChange({
      ...analysis,
      projectTitle: draftTitle.trim(),
      summary: draftSummary.trim() || analysis.summary,
    });
    setEditingHeader(false);
  }

  function updateConfirmed(updated: RequirementItem) {
    if (updated.evidenceStale) {
      const nextConfirmed = analysis.confirmedRequirements.filter(
        (item) => item.id !== updated.id
      );
      syncDownstreamStaleness(nextConfirmed);
      onChange({
        ...analysis,
        confirmedRequirements: nextConfirmed,
        unclearRequirements: [
          {
            ...updated,
            classification: "unclear",
            clarificationNeeded:
              updated.clarificationNeeded || "Edited — evidence review required.",
          },
          ...analysis.unclearRequirements,
        ],
      });
      return;
    }

    const nextConfirmed = analysis.confirmedRequirements.map((item) =>
      item.id === updated.id ? updated : item
    );
    syncDownstreamStaleness(nextConfirmed);
    onChange({ ...analysis, confirmedRequirements: nextConfirmed });
  }

  function deleteConfirmed(id: string) {
    const nextConfirmed = analysis.confirmedRequirements.filter(
      (item) => item.id !== id
    );
    syncDownstreamStaleness(nextConfirmed);
    onChange({ ...analysis, confirmedRequirements: nextConfirmed });
  }

  function moveToUnclear(id: string) {
    const target = analysis.confirmedRequirements.find((item) => item.id === id);
    if (!target) return;
    const nextConfirmed = analysis.confirmedRequirements.filter(
      (item) => item.id !== id
    );
    syncDownstreamStaleness(nextConfirmed);
    onChange({
      ...analysis,
      confirmedRequirements: nextConfirmed,
      unclearRequirements: [
        {
          ...target,
          classification: "unclear",
          manualDecision: "flagged_unclear",
        },
        ...analysis.unclearRequirements,
      ],
    });
  }

  function updateUnclear(updated: RequirementItem) {
    onChange({
      ...analysis,
      unclearRequirements: analysis.unclearRequirements.map((item) =>
        item.id === updated.id ? updated : item
      ),
    });
  }

  function deleteUnclear(id: string) {
    onChange({
      ...analysis,
      unclearRequirements: analysis.unclearRequirements.filter(
        (item) => item.id !== id
      ),
    });
  }

  function toggleManualAccept(id: string) {
    onChange({
      ...analysis,
      unclearRequirements: analysis.unclearRequirements.map((item) =>
        item.id === id
          ? {
              ...item,
              manualDecision:
                item.manualDecision === "accepted" ? undefined : "accepted",
            }
          : item
      ),
    });
  }

  function updateMissing(updated: MissingDecisionItem) {
    onChange({
      ...analysis,
      missingDecisions: analysis.missingDecisions.map((item) =>
        item.id === updated.id ? updated : item
      ),
    });
  }

  function addMissing(item: MissingDecisionItem) {
    onChange({ ...analysis, missingDecisions: [...analysis.missingDecisions, item] });
  }

  function deleteMissing(id: string) {
    onChange({
      ...analysis,
      missingDecisions: analysis.missingDecisions.filter((item) => item.id !== id),
    });
  }

  function updateDeliverable(updated: DeliverableItem) {
    onChange({
      ...analysis,
      deliverables: analysis.deliverables.map((item) =>
        item.id === updated.id ? updated : item
      ),
    });
  }

  function addDeliverable(item: DeliverableItem) {
    onChange({ ...analysis, deliverables: [...analysis.deliverables, item] });
  }

  function deleteDeliverable(id: string) {
    onChange({
      ...analysis,
      deliverables: analysis.deliverables.filter((item) => item.id !== id),
    });
  }

  function updateQuestion(updated: ClientQuestionItem) {
    onChange({
      ...analysis,
      clientQuestions: analysis.clientQuestions.map((item) =>
        item.id === updated.id ? updated : item
      ),
    });
  }

  function addQuestion(item: ClientQuestionItem) {
    onChange({ ...analysis, clientQuestions: [...analysis.clientQuestions, item] });
  }

  function deleteQuestion(id: string) {
    onChange({
      ...analysis,
      clientQuestions: analysis.clientQuestions.filter((item) => item.id !== id),
    });
  }

  const verifiedConfirmedCount = analysis.confirmedRequirements.filter(
    (r) =>
      r.classification === "confirmed" &&
      !r.evidenceStale &&
      r.evidence.sourceSpan.verified &&
      r.evidence.semanticSupport.status === "supported"
  ).length;

  const responseEvents = (shareStatus?.events ?? []).filter(
    (e) => e.eventType === "client_response"
  );
  const reviewedIds = new Set(shareStatus?.reviewedResponseEventIds ?? []);
  const unreviewedCount = responseEvents.filter((e) => !reviewedIds.has(e.id)).length;

  const workflowSteps: WorkflowStepDefinition[] = useMemo(() => {
    const understandState =
      analysis.contradictions.length > 0 || analysis.metadata.unverifiedQuoteCount > 0
        ? "needs_attention"
        : "completed";

    const clarifyState =
      analysis.clientQuestions.length === 0
        ? "completed"
        : unreviewedCount > 0
          ? "needs_attention"
          : shareStatus &&
              shareStatus.answeredQuestionIds.length >= shareStatus.totalQuestions &&
              responseEvents.length > 0
            ? "completed"
            : shareStatus
              ? "in_progress"
              : "not_started";

    const approvedCount = Object.values(scopeApprovals).filter(
      (s) => s.decision === "included"
    ).length;
    const scopeState =
      approvedCount > 0 && analysis.missingDecisions.length === 0
        ? "completed"
        : Object.keys(scopeApprovals).length > 0
          ? "in_progress"
          : analysis.missingDecisions.length > 0
            ? "needs_attention"
            : "not_started";

    const planState = executionPlan?.isStale
      ? "needs_attention"
      : executionPlan
        ? executionPlan.steps.some((s) => s.blockedByPendingDecision)
          ? "in_progress"
          : "completed"
        : verifiedConfirmedCount === 0
          ? "blocked"
          : "not_started";

    const estimateState = estimate?.isStale
      ? "needs_attention"
      : estimate && estimate.hourlyRate && estimate.hourlyRate > 0
        ? "completed"
        : estimate
          ? "in_progress"
          : verifiedConfirmedCount === 0
            ? "blocked"
            : "not_started";

    return [
      {
        id: "understand",
        number: 1,
        label: "Step 1 — Understand Request",
        shortLabel: "Understand",
        state: understandState,
        detail: `${analysis.confirmedRequirements.length} conf · ${analysis.unclearRequirements.length} unclear`,
      },
      {
        id: "clarify",
        number: 2,
        label: "Step 2 — Clarify With Client",
        shortLabel: "Clarify",
        state: clarifyState,
        detail:
          unreviewedCount > 0
            ? `${unreviewedCount} new response${unreviewedCount === 1 ? "" : "s"}`
            : shareStatus
              ? `${shareStatus.answeredQuestionIds.length}/${shareStatus.totalQuestions} answered`
              : `${analysis.clientQuestions.length} questions`,
      },
      {
        id: "scope",
        number: 3,
        label: "Step 3 — Confirm Scope",
        shortLabel: "Confirm Scope",
        state: scopeState,
        detail:
          approvedCount > 0
            ? `${approvedCount} approved`
            : `${analysis.missingDecisions.length} pending`,
      },
      {
        id: "plan",
        number: 4,
        label: "Step 4 — Create Execution Plan",
        shortLabel: "Execution Plan",
        state: planState,
        detail: executionPlan
          ? `${executionPlan.steps.length} steps`
          : verifiedConfirmedCount === 0
            ? "Needs scope"
            : "Ready",
      },
      {
        id: "estimate",
        number: 5,
        label: "Step 5 — Estimate Project",
        shortLabel: "Estimate",
        state: estimateState,
        detail: estimate?.isStale
          ? "Review needed"
          : estimate
            ? `${estimate.tasks.length} tasks`
            : verifiedConfirmedCount === 0
              ? "Needs scope"
              : "Not started",
      },
      {
        id: "export",
        number: 6,
        label: "Step 6 — Export Project Brief",
        shortLabel: "Export",
        state: hasExported ? "completed" : "not_started",
        detail: hasExported ? "PDF exported" : "Copy / PDF",
      },
    ];
  }, [
    analysis,
    estimate,
    executionPlan,
    hasExported,
    responseEvents.length,
    scopeApprovals,
    shareStatus,
    unreviewedCount,
    verifiedConfirmedCount,
  ]);

  const activeIndex = STEP_ORDER.indexOf(activeStep);
  const goBack = () => {
    const prev = STEP_ORDER[activeIndex - 1];
    if (prev) selectStep(prev);
  };
  const goNext = () => {
    const next = STEP_ORDER[activeIndex + 1];
    if (next) selectStep(next);
  };

  return (
    <div className="space-y-6">
      {/* Compact persistent project overview header */}
      <section className="rounded-lg border border-border bg-surface p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1">
            {editingHeader ? (
              <div className="space-y-2.5">
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-lg font-semibold text-foreground"
                  aria-label="Edit project title"
                />
                <textarea
                  value={draftSummary}
                  onChange={(e) => setDraftSummary(e.target.value)}
                  rows={2}
                  className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm text-foreground"
                  aria-label="Edit project summary"
                />
                <div className="flex items-center gap-2">
                  <Button size="sm" onClick={saveHeaderEdit} disabled={!draftTitle.trim()}>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Save
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditingHeader(false)}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-semibold tracking-tight text-foreground">
                    {analysis.projectTitle}
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftTitle(analysis.projectTitle);
                      setDraftSummary(analysis.summary);
                      setEditingHeader(true);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md p-1 text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground"
                    aria-label="Edit project title and summary"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
                <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                  {analysis.summary}
                </p>
              </>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Badge variant="confirmed">
                {analysis.confirmedRequirements.length} Confirmed
              </Badge>
              <Badge variant="unclear">
                {analysis.unclearRequirements.length} Unclear
              </Badge>
              <Badge variant="missing">
                {analysis.missingDecisions.length} Missing
              </Badge>
              {analysis.contradictions.length > 0 ? (
                <Badge variant="missing">
                  {analysis.contradictions.length} Contradiction
                  {analysis.contradictions.length === 1 ? "" : "s"}
                </Badge>
              ) : null}
              <Badge variant="outline">
                {analysis.deliverables.length}{" "}
                {analysis.deliverables.length === 1 ? "Deliverable" : "Deliverables"}
              </Badge>
              <Badge variant="accent">
                {analysis.clientQuestions.length}{" "}
                {analysis.clientQuestions.length === 1 ? "Question" : "Questions"}
              </Badge>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <CopyButton
              text={formatCompleteBrief(analysis, {
                estimate,
                shareStatus,
                executionPlan,
                scopeApprovals,
              })}
              label="Copy brief"
              copiedLabel="Brief copied"
              variant="secondary"
              size="default"
            />
            <Button
              variant="default"
              size="default"
              onClick={handleDownloadPdf}
              disabled={exportingPdf}
            >
              {exportingPdf ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Preparing PDF...
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Download PDF
                </>
              )}
            </Button>
          </div>
        </div>

        {pdfError ? (
          <p role="alert" className="mt-3 text-xs font-medium text-missing-text">
            {pdfError}
          </p>
        ) : null}

        {analysis.metadata.warnings.length > 0 ? (
          <div className="mt-4 flex items-start gap-2.5 rounded-md border border-unclear-border bg-unclear-bg px-3.5 py-2.5 text-xs text-unclear-text">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <ul className="space-y-1">
              {analysis.metadata.warnings.map((warning, idx) => (
                <li key={`${warning}-${idx}`}>{warning}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {/* Guided 6-step workflow navigator */}
      <WorkflowStepNavigator
        steps={workflowSteps}
        activeStep={activeStep}
        onSelectStep={selectStep}
      />

      {/* STEP 1 — UNDERSTAND REQUEST */}
      {activeStep === "understand" ? (
        <div className="space-y-6">
          <div className="flex items-center justify-between rounded-md border border-border bg-surface px-4 py-3 text-xs">
            <span className="text-muted-foreground">
              <strong className="text-foreground">Facts vs AI suggestions:</strong>{" "}
              Quoted requirements come verbatim from the client request. Missing
              decisions and recommendations are flagged separately.
            </span>
            <button
              type="button"
              onClick={() => setShowOriginal((prev) => !prev)}
              className="ml-3 inline-flex shrink-0 cursor-pointer items-center gap-1 font-medium text-primary hover:underline"
              aria-expanded={showOriginal}
            >
              {showOriginal ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {showOriginal ? "Hide original" : "Original request"}
            </button>
          </div>
          {showOriginal ? (
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-surface p-4 font-sans text-xs leading-6 text-slate-700">
              {analysis.originalRequest}
            </pre>
          ) : null}

          {analysis.contradictions.length > 0 ? (
            <section
              aria-labelledby="contradictions-heading"
              className="rounded-lg border border-missing-border bg-missing-bg/50 p-5 sm:p-6"
            >
              <div className="flex items-center gap-2.5 border-b border-missing-border pb-3">
                <AlertOctagon className="h-5 w-5 text-missing" aria-hidden="true" />
                <h3
                  id="contradictions-heading"
                  className="text-base font-semibold text-missing-text"
                >
                  Potential Contradictions Flagged
                </h3>
                <Badge variant="missing">{analysis.contradictions.length}</Badge>
              </div>
              <p className="mt-2.5 text-xs text-slate-700">
                Both conflicting statements are preserved verbatim below instead of
                being resolved automatically.
              </p>
              <div className="mt-4 divide-y divide-missing-border">
                {analysis.contradictions.map((item) => (
                  <article key={item.id} className="py-3 first:pt-0 last:pb-0">
                    <h4 className="text-sm font-semibold text-foreground">{item.topic}</h4>
                    <p className="mt-1 text-sm text-slate-700">{item.explanation}</p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <blockquote className="rounded-r-md border-l-2 border-missing bg-surface px-3 py-2">
                        <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          Statement A
                          {item.statementA.sourceSpan.verified ? " · Verified" : " · Unverified"}
                        </span>
                        <p className="mt-1 text-xs leading-5 text-foreground italic">
                          &ldquo;{item.statementA.quote}&rdquo;
                        </p>
                      </blockquote>
                      <blockquote className="rounded-r-md border-l-2 border-missing bg-surface px-3 py-2">
                        <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          Statement B
                          {item.statementB.sourceSpan.verified ? " · Verified" : " · Unverified"}
                        </span>
                        <p className="mt-1 text-xs leading-5 text-foreground italic">
                          &ldquo;{item.statementB.quote}&rdquo;
                        </p>
                      </blockquote>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          <ConfirmedRequirements
            items={analysis.confirmedRequirements}
            onUpdate={updateConfirmed}
            onDelete={deleteConfirmed}
            onMoveToUnclear={moveToUnclear}
          />
          <UnclearRequirements
            items={analysis.unclearRequirements}
            onUpdate={updateUnclear}
            onDelete={deleteUnclear}
            onToggleManualAccept={toggleManualAccept}
          />
          <MissingDecisions
            items={analysis.missingDecisions}
            onUpdate={updateMissing}
            onAdd={addMissing}
            onDelete={deleteMissing}
          />
          <DeliverablesList
            items={analysis.deliverables}
            onUpdate={updateDeliverable}
            onAdd={addDeliverable}
            onDelete={deleteDeliverable}
          />
        </div>
      ) : null}

      {/* STEP 2 — CLARIFY WITH CLIENT */}
      {activeStep === "clarify" ? (
        <div className="space-y-6">
          <ClientQuestions
            items={analysis.clientQuestions}
            onUpdate={updateQuestion}
            onAdd={addQuestion}
            onDelete={deleteQuestion}
          />
          <ClientReviewPanel
            key={analysis.id}
            analysis={analysis}
            projectId={projectId}
            initialShare={
              initialProjectState?.shareId && initialProjectState.sharePublicUrl
                ? {
                    shareId: initialProjectState.shareId,
                    publicUrl: initialProjectState.sharePublicUrl,
                    status: initialProjectState.shareStatus,
                  }
                : null
            }
            onStatusChange={setShareStatus}
            onShareCreated={(shareId, sharePublicUrl) =>
              onProjectStateChange?.({ shareId, sharePublicUrl })
            }
            createTriggerRef={createShareTriggerRef}
          />
        </div>
      ) : null}

      {/* STEP 3 — CONFIRM SCOPE */}
      {activeStep === "scope" ? (
        <ScopeConfirmationPanel
          analysis={analysis}
          approvals={scopeApprovals}
          onSetDecision={handleSetScopeDecision}
        />
      ) : null}

      {/* STEP 4 — CREATE EXECUTION PLAN */}
      {activeStep === "plan" ? (
        <ProjectExecutionPlanPanel
          analysis={analysis}
          plan={executionPlan}
          onChange={handleExecutionPlanChange}
        />
      ) : null}

      {/* STEP 5 — ESTIMATE PROJECT */}
      {activeStep === "estimate" ? (
        <PreliminaryEstimate
          analysis={analysis}
          estimate={estimate}
          executionPlan={executionPlan}
          onChange={handleEstimateChange}
        />
      ) : null}

      {/* STEP 6 — YOUR PROJECT BUILD GUIDE & FINAL BRIEF */}
      {activeStep === "export" ? (
        <section className="space-y-6 rounded-lg border border-border bg-surface p-5 shadow-xs sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
            <div className="flex items-center gap-2.5">
              <FileDown className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <h3 className="text-base font-semibold text-foreground">
                  Download your Project Build Guide
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Your complete instructions for developing this project from initial
                  setup to final deployment.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowGuidePreview((prev) => !prev)}
                aria-expanded={showGuidePreview}
              >
                {showGuidePreview ? "Hide preview" : "Preview guide"}
              </Button>
              <CopyButton
                text={formatCompleteBrief(analysis, {
                  estimate,
                  shareStatus,
                  executionPlan,
                  scopeApprovals,
                })}
                label="Copy complete guide"
                copiedLabel="Guide copied"
                variant="secondary"
                size="sm"
              />
              <Button size="sm" onClick={handleDownloadPdf} disabled={exportingPdf}>
                {exportingPdf ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Preparing PDF...
                  </>
                ) : (
                  <>
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Download complete PDF
                  </>
                )}
              </Button>
            </div>
          </div>

          {showGuidePreview ? (
            <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-background p-4 font-sans text-xs leading-6 text-slate-700">
              {formatCompleteBrief(analysis, {
                estimate,
                shareStatus,
                executionPlan,
                scopeApprovals,
              })}
            </pre>
          ) : null}

          {/* Summary grid separating facts, approvals, pending decisions & AI proposals */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-md bg-background p-4 text-xs">
              <h4 className="font-semibold text-foreground">Client requirements</h4>
              <p className="mt-1 text-slate-700">
                {analysis.confirmedRequirements.length} confirmed &middot;{" "}
                {analysis.unclearRequirements.length} unclear &middot;{" "}
                {analysis.contradictions.length} contradictions
              </p>
            </div>
            <div className="rounded-md bg-background p-4 text-xs">
              <h4 className="font-semibold text-foreground">Freelancer-approved scope</h4>
              <p className="mt-1 text-slate-700">
                {
                  Object.values(scopeApprovals).filter((s) => s.decision === "included")
                    .length
                }{" "}
                approved &middot;{" "}
                {
                  Object.values(scopeApprovals).filter((s) => s.decision === "excluded")
                    .length
                }{" "}
                excluded
              </p>
            </div>
            <div className="rounded-md bg-background p-4 text-xs">
              <h4 className="font-semibold text-foreground">Pending client decisions</h4>
              <p className="mt-1 text-slate-700">
                {analysis.missingDecisions.length} missing decision
                {analysis.missingDecisions.length === 1 ? "" : "s"} &middot;{" "}
                {responseEvents.length} client response
                {responseEvents.length === 1 ? "" : "s"}
              </p>
            </div>
            <div className="rounded-md bg-background p-4 text-xs">
              <h4 className="font-semibold text-foreground">
                AI recommendations awaiting approval
              </h4>
              <p className="mt-1 text-slate-700">
                {executionPlan
                  ? `${executionPlan.techStack.filter((t) => t.approvalStatus === "pending_approval").length} tech choices · ${executionPlan.designDirection.approvalStatus === "pending_approval" ? "Design direction pending" : `Design: ${executionPlan.designDirection.approvalStatus}`}`
                  : "Create your build plan in Step 4 to see proposals."}
              </p>
            </div>
          </div>

          {/* Complete numbered development sequence */}
          <div>
            <h4 className="text-sm font-semibold text-foreground">
              Numbered development steps
            </h4>
            {!executionPlan ? (
              <p className="mt-2 rounded-md border border-dashed border-border bg-background px-4 py-4 text-xs text-muted-foreground">
                No execution plan created yet. Return to{" "}
                <button
                  type="button"
                  onClick={() => setActiveStep("plan")}
                  className="cursor-pointer font-medium text-primary hover:underline"
                >
                  Step 4 — Execution Plan
                </button>{" "}
                to generate the step-by-step build sequence.
              </p>
            ) : (
              <ol className="mt-3 divide-y divide-border rounded-md border border-border">
                {executionPlan.steps.map((step, idx) => (
                  <li key={step.id} className="space-y-1 p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground">
                        Step {step.stepNumber}: {step.title}
                      </span>
                      <span className="text-[11px] font-medium text-muted-foreground">
                        {idx === 0
                          ? "Start here"
                          : idx === executionPlan.steps.length - 1
                            ? "Final step"
                            : idx === 1
                              ? "After this"
                              : "Then continue"}
                      </span>
                    </div>
                    <p className="leading-5 text-slate-700">
                      <strong>Build:</strong> {step.whatToDo}
                    </p>
                    <p className="text-muted-foreground">
                      <strong>Tools:</strong>{" "}
                      {step.toolsAndTech.join(", ") || "TBD"} &middot;{" "}
                      <strong>First:</strong>{" "}
                      {step.dependencies.length > 0
                        ? step.dependencies.join(", ")
                        : "Start right away"}
                    </p>
                    <p className="text-muted-foreground">
                      <strong>Ready before next step:</strong> {step.expectedOutput}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {/* Testing, Deployment & Time/Cost summary */}
          <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2 text-xs">
            <div>
              <h4 className="font-semibold text-foreground">
                Testing, quality &amp; handover
              </h4>
              {executionPlan && executionPlan.engineeringPractices.length > 0 ? (
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-700">
                  {executionPlan.engineeringPractices.slice(0, 5).map((p, idx) => (
                    <li key={idx}>
                      <strong>{p.practice}</strong> ({p.appliesToPhase})
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-muted-foreground">
                  Review responsive UI, error handling, tests, and deployment before handover.
                </p>
              )}
            </div>
            <div>
              <h4 className="font-semibold text-foreground">Time &amp; cost estimate</h4>
              {estimate ? (
                <p className="mt-1.5 leading-5 text-slate-700">
                  {estimate.tasks.length} implementation tasks synced
                  {estimate.hourlyRate
                    ? ` at ${estimate.currency} ${estimate.hourlyRate}/hr (${estimate.contingencyPercent}% suggested contingency).`
                    : ". Enter your hourly rate in Step 5 to calculate labour cost."}
                  {estimate.isStale ? " (Review needed — scope changed.)" : ""}
                </p>
              ) : (
                <p className="mt-1 text-muted-foreground">
                  Not yet generated. Visit{" "}
                  <button
                    type="button"
                    onClick={() => setActiveStep("estimate")}
                    className="cursor-pointer font-medium text-primary hover:underline"
                  >
                    Step 5 — Estimate
                  </button>{" "}
                  when build scope is confirmed.
                </p>
              )}
            </div>
          </div>
        </section>
      ) : null}

      {/* Back / Continue workflow bar */}
      <div className="flex items-center justify-between border-t border-border pt-4">
        <Button
          variant="secondary"
          size="sm"
          onClick={goBack}
          disabled={activeIndex === 0}
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back
        </Button>
        <span className="text-xs text-muted-foreground">
          Step {activeIndex + 1} of {STEP_ORDER.length}
        </span>
        <Button
          variant={activeIndex === STEP_ORDER.length - 1 ? "secondary" : "default"}
          size="sm"
          onClick={goNext}
          disabled={activeIndex === STEP_ORDER.length - 1}
        >
          Continue
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
