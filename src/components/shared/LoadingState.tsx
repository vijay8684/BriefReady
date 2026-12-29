"use client";

import { Loader2 } from "lucide-react";

const STAGES = [
  "Extracting atomic requirements from the client request",
  "Classifying confirmed, unclear, and missing scope decisions",
  "Verifying exact quotations and semantic evidence support",
  "Generating and prioritising client clarification questions",
] as const;

export function LoadingState() {
  return (
    <section
      aria-live="polite"
      aria-busy="true"
      className="rounded-lg border border-border bg-surface p-6 shadow-xs sm:p-8"
    >
      <div className="flex items-start gap-3">
        <Loader2
          className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-primary"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-foreground">
            Analysing client request
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            BriefReady is breaking down requirements, checking supporting quotations
            against the original text, and drafting client questions. This usually
            takes 10&ndash;25 seconds.
          </p>
        </div>
      </div>

      <ul className="mt-6 space-y-3 border-t border-border pt-5">
        {STAGES.map((stage) => (
          <li key={stage} className="flex items-center gap-3 text-sm text-muted-foreground">
            <span
              className="h-2 w-2 shrink-0 rounded-full bg-indigo-200"
              aria-hidden="true"
            />
            <span>{stage}</span>
          </li>
        ))}
      </ul>

      <div className="mt-6 grid gap-3 sm:grid-cols-2" aria-hidden="true">
        <div className="skeleton-shimmer h-16 rounded-md" />
        <div className="skeleton-shimmer h-16 rounded-md" />
      </div>
    </section>
  );
}
