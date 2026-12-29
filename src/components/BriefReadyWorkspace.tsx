"use client";

import { CheckCircle2, FileSearch, AlertTriangle } from "lucide-react";
import { AppHeader } from "@/components/layout/AppHeader";
import { AppFooter } from "@/components/layout/AppFooter";
import { RequestForm } from "@/components/request/RequestForm";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorMessage } from "@/components/shared/ErrorMessage";
import { AnalysisResults } from "@/components/results/AnalysisResults";
import { useBriefAnalysis } from "@/features/brief-analysis/hooks/useBriefAnalysis";

const WORKFLOW_NOTES = [
  {
    icon: CheckCircle2,
    iconClass: "text-confirmed",
    title: "Evidence-backed scope",
    description:
      "Every confirmed and unclear item keeps its verbatim client quotation, checked for exact match and semantic support.",
  },
  {
    icon: AlertTriangle,
    iconClass: "text-unclear",
    title: "Flags gaps & contradictions",
    description:
      "Ambiguous statements stay unclear, absent decisions are never invented, and conflicting claims are shown side by side.",
  },
  {
    icon: FileSearch,
    iconClass: "text-primary",
    title: "Edit, copy & export PDF",
    description:
      "Refine requirements directly, check off deliverables, copy plain text, and export the latest edited brief as a PDF.",
  },
] as const;

export function BriefReadyWorkspace() {
  const {
    requestText,
    setRequestText,
    isLoading,
    analysis,
    error,
    validationError,
    submit,
    updateAnalysis,
    dismissError,
    reset,
  } = useBriefAnalysis();

  const hasResults = Boolean(analysis);

  return (
    <>
      <AppHeader onReset={reset} showNewBrief={hasResults || isLoading} />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <div className="space-y-8">
          {/* Focused product heading */}
          <section className="max-w-2xl">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Turn messy client requests into verified project briefs
            </h1>
            <p className="mt-2.5 text-sm leading-6 text-muted-foreground sm:text-base">
              Paste raw client messages to separate confirmed scope from unclear
              requests and missing decisions &mdash; backed by source quotations
              and ready-to-send client questions.
            </p>
          </section>

          {/* Request input form */}
          <RequestForm
            value={requestText}
            onChange={setRequestText}
            onSubmit={submit}
            isLoading={isLoading}
            validationError={validationError}
            compact={hasResults}
          />

          {/* API error feedback */}
          {error ? (
            <ErrorMessage
              message={error.message}
              details={error.details}
              onRetry={submit}
              onDismiss={dismissError}
            />
          ) : null}

          {/* Active loading feedback */}
          {isLoading ? <LoadingState /> : null}

          {/* Editable analysis results */}
          {!isLoading && analysis ? (
            <AnalysisResults analysis={analysis} onChange={updateAnalysis} />
          ) : null}

          {/* Calm initial empty state explaining the workflow */}
          {!isLoading && !analysis && !error ? (
            <section
              aria-label="How BriefReady works"
              className="grid gap-4 border-t border-border pt-8 sm:grid-cols-3"
            >
              {WORKFLOW_NOTES.map(({ icon: Icon, iconClass, title, description }) => (
                <div key={title} className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Icon className={`h-4 w-4 shrink-0 ${iconClass}`} aria-hidden="true" />
                    <h2 className="text-sm font-semibold text-foreground">{title}</h2>
                  </div>
                  <p className="text-xs leading-5 text-muted-foreground">
                    {description}
                  </p>
                </div>
              ))}
            </section>
          ) : null}
        </div>
      </main>

      <AppFooter />
    </>
  );
}
