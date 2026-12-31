"use client";

import { useState } from "react";
import {
  AlertOctagon,
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  Pencil,
  Check,
  X,
  Info,
} from "lucide-react";
import type {
  BriefAnalysisResult,
  ClientQuestionItem,
  DeliverableItem,
  MissingDecisionItem,
  RequirementItem,
} from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/shared/CopyButton";
import { ConfirmedRequirements } from "@/components/results/ConfirmedRequirements";
import { UnclearRequirements } from "@/components/results/UnclearRequirements";
import { MissingDecisions } from "@/components/results/MissingDecisions";
import { DeliverablesList } from "@/components/results/DeliverablesList";
import { ClientQuestions } from "@/components/results/ClientQuestions";
import { formatCompleteBrief } from "@/lib/utils/format-brief";
import { downloadBriefPdf } from "@/lib/pdf/download-pdf";

interface AnalysisResultsProps {
  analysis: BriefAnalysisResult;
  onChange: (updated: BriefAnalysisResult) => void;
}

export function AnalysisResults({ analysis, onChange }: AnalysisResultsProps) {
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [editingHeader, setEditingHeader] = useState(false);
  const [draftTitle, setDraftTitle] = useState(analysis.projectTitle);
  const [draftSummary, setDraftSummary] = useState(analysis.summary);

  async function handleDownloadPdf() {
    setExportingPdf(true);
    setPdfError(null);
    try {
      await downloadBriefPdf(analysis);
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
      // Editing a confirmed requirement's statement invalidates its previous
      // evidence verification — move it out of evidence-verified Confirmed.
      onChange({
        ...analysis,
        confirmedRequirements: analysis.confirmedRequirements.filter(
          (item) => item.id !== updated.id
        ),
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

    onChange({
      ...analysis,
      confirmedRequirements: analysis.confirmedRequirements.map((item) =>
        item.id === updated.id ? updated : item
      ),
    });
  }

  function deleteConfirmed(id: string) {
    onChange({
      ...analysis,
      confirmedRequirements: analysis.confirmedRequirements.filter(
        (item) => item.id !== id
      ),
    });
  }

  function moveToUnclear(id: string) {
    const target = analysis.confirmedRequirements.find((item) => item.id === id);
    if (!target) return;
    onChange({
      ...analysis,
      confirmedRequirements: analysis.confirmedRequirements.filter(
        (item) => item.id !== id
      ),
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
    // Manual acceptance stays separate from evidence classification; it never
    // promotes an Unclear item into evidence-verified Confirmed.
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
    onChange({
      ...analysis,
      missingDecisions: [...analysis.missingDecisions, item],
    });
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
    onChange({
      ...analysis,
      deliverables: [...analysis.deliverables, item],
    });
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
    onChange({
      ...analysis,
      clientQuestions: [...analysis.clientQuestions, item],
    });
  }

  function deleteQuestion(id: string) {
    onChange({
      ...analysis,
      clientQuestions: analysis.clientQuestions.filter((item) => item.id !== id),
    });
  }

  return (
    <div className="space-y-8">
      {/* Brief header + primary export actions */}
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
                    title="Edit title and summary"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
                <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted-foreground">
                  {analysis.summary}
                </p>
              </>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2">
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
              text={formatCompleteBrief(analysis)}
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

        {/* Original request toggle */}
        <div className="mt-4 border-t border-border pt-3">
          <button
            type="button"
            onClick={() => setShowOriginal((prev) => !prev)}
            className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            aria-expanded={showOriginal}
          >
            {showOriginal ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {showOriginal ? "Hide original client request" : "View original client request"}
          </button>
          {showOriginal ? (
            <pre className="mt-2.5 max-h-64 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-background p-3.5 font-sans text-xs leading-6 text-slate-700">
              {analysis.originalRequest}
            </pre>
          ) : null}
        </div>
      </section>

      {/* Flagged Contradictions (shown only when present) */}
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
            Both conflicting statements are preserved verbatim below instead of being resolved automatically.
          </p>
          <div className="mt-4 space-y-3">
            {analysis.contradictions.map((item) => (
              <article
                key={item.id}
                className="rounded-md border border-missing-border bg-surface p-4"
              >
                <h4 className="text-sm font-semibold text-foreground">{item.topic}</h4>
                <p className="mt-1 text-sm text-slate-700">{item.explanation}</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <blockquote className="rounded-r-md border-l-2 border-missing bg-background px-3 py-2">
                    <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      Statement A
                      {item.statementA.sourceSpan.verified ? " · Verified" : " · Unverified"}
                    </span>
                    <p className="mt-1 text-xs leading-5 text-foreground italic">
                      &ldquo;{item.statementA.quote}&rdquo;
                    </p>
                  </blockquote>
                  <blockquote className="rounded-r-md border-l-2 border-missing bg-background px-3 py-2">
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

      <ClientQuestions
        items={analysis.clientQuestions}
        onUpdate={updateQuestion}
        onAdd={addQuestion}
        onDelete={deleteQuestion}
      />
    </div>
  );
}
