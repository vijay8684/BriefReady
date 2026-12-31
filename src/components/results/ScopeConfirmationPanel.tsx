"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  ShieldAlert,
  SlidersHorizontal,
  XCircle,
} from "lucide-react";
import type { BriefAnalysisResult, RequirementItem } from "@/types";
import type {
  ScopeApprovalRecord,
  ScopeDecision,
} from "@/features/execution-plan/types/plan";
import { Badge } from "@/components/ui/badge";
import { findNegationCue } from "@/lib/utils/negation";
import {
  REQUIREMENT_KIND_LABEL,
  inferRequirementKind,
  isBuildScopeKind,
} from "@/lib/utils/requirement-kind";

interface ScopeConfirmationPanelProps {
  analysis: BriefAnalysisResult;
  approvals: Record<string, ScopeApprovalRecord>;
  onSetDecision: (requirementId: string, decision: ScopeDecision) => void;
}

function isExplicitlyExcluded(req: RequirementItem): boolean {
  const titleNeg = /\b(exclu|no |without|not include|do not|don't)/i.test(req.title);
  const stmtNeg = Boolean(findNegationCue(req.statement));
  return titleNeg || stmtNeg;
}

export function ScopeConfirmationPanel({
  analysis,
  approvals,
  onSetDecision,
}: ScopeConfirmationPanelProps) {
  const [showHistory, setShowHistory] = useState(false);

  const { included, needsClarification, excluded, constraints } = useMemo(() => {
    const inc: RequirementItem[] = [];
    const clar: RequirementItem[] = [];
    const exc: RequirementItem[] = [];
    const cons: RequirementItem[] = [];

    for (const req of [
      ...analysis.confirmedRequirements,
      ...analysis.unclearRequirements,
    ]) {
      const kind = inferRequirementKind(req);
      const decision = approvals[req.id]?.decision;

      // Deadlines, budgets, technologies, design preferences, and quality rules
      // stay in Project Constraints & Preferences — NEVER in Deliverables/Included build scope!
      if (!isBuildScopeKind(kind) && !decision) {
        if (isExplicitlyExcluded(req)) {
          exc.push(req);
        } else {
          cons.push(req);
        }
        continue;
      }

      if (decision === "excluded") {
        exc.push(req);
      } else if (decision === "conditional") {
        clar.push(req);
      } else if (decision === "included") {
        inc.push(req);
      } else if (isExplicitlyExcluded(req)) {
        exc.push(req);
      } else if (
        req.classification === "confirmed" &&
        !req.evidenceStale &&
        req.evidence.sourceSpan.verified &&
        req.evidence.semanticSupport.status === "supported"
      ) {
        inc.push(req);
      } else {
        clar.push(req);
      }
    }

    return {
      included: inc,
      needsClarification: clar,
      excluded: exc,
      constraints: cons,
    };
  }, [analysis.confirmedRequirements, analysis.unclearRequirements, approvals]);

  const approvedCount = included.filter(
    (r) => approvals[r.id]?.decision === "included"
  ).length;

  const history = useMemo(
    () =>
      Object.values(approvals).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt)
      ),
    [approvals]
  );

  function findRelatedQuestion(reqId: string): string | undefined {
    return analysis.clientQuestions.find((q) => q.relatedIds.includes(reqId))
      ?.question;
  }

  return (
    <section
      aria-labelledby="scope-confirm-heading"
      className="rounded-lg border border-border bg-surface p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-2.5">
          <ClipboardCheck className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <h3
              id="scope-confirm-heading"
              className="text-base font-semibold text-foreground"
            >
              What are we agreeing to build?
            </h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Choose which features and deliverables you agree to provide to the client.
              </p>
            </div>
          </div>
          {included.length > 0 ? (
            <Badge variant={approvedCount > 0 && approvedCount === included.length ? "confirmed" : "outline"}>
              {approvedCount} of {included.length} included
            </Badge>
          ) : null}
        </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-2">
        {/* A. INCLUDE IN THIS PROJECT */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-confirmed" aria-hidden="true" />
            <h4 className="text-sm font-semibold text-foreground">
              Include in this project ({included.length})
            </h4>
          </div>
          {included.length === 0 ? (
            <p className="rounded-md border border-dashed border-border bg-background px-4 py-4 text-xs leading-5 text-muted-foreground">
              No features are ready to include yet. Review the unclear requirements
              and request the missing details from your client.
            </p>
          ) : (
            <ul className="divide-y divide-border rounded-md border border-border">
              {included.map((req) => {
                const isApproved = approvals[req.id]?.decision === "included";
                const isVerified =
                  req.classification === "confirmed" && !req.evidenceStale;
                return (
                  <li key={req.id} className="space-y-2 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium text-foreground">
                        {req.title}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={isApproved ? "confirmed" : "outline"}>
                          {isApproved
                            ? "Included"
                            : "Awaiting decision"}
                        </Badge>
                        {isVerified ? (
                          <span className="text-[11px] text-confirmed-text">
                            Evidence verified
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <p className="text-xs leading-5 text-muted-foreground">
                      {req.statement}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      {!isApproved ? (
                        <button
                          type="button"
                          onClick={() => onSetDecision(req.id, "included")}
                          className="cursor-pointer font-semibold text-primary hover:underline"
                        >
                          Include
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => onSetDecision(req.id, "conditional")}
                        className="cursor-pointer text-muted-foreground hover:text-unclear-text"
                      >
                        Needs clarification
                      </button>
                      <button
                        type="button"
                        onClick={() => onSetDecision(req.id, "excluded")}
                        className="cursor-pointer text-muted-foreground hover:text-missing-text"
                      >
                        Exclude
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* B. ASK THE CLIENT FIRST + C. NOT INCLUDED */}
        <div className="space-y-6">
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-unclear" aria-hidden="true" />
              <h4 className="text-sm font-semibold text-foreground">
                Ask the client first ({needsClarification.length})
              </h4>
            </div>
            {needsClarification.length === 0 ? (
              <p className="text-xs text-muted-foreground">None remaining.</p>
            ) : (
              <ul className="divide-y divide-border rounded-md border border-border">
                {needsClarification.map((req) => {
                  const relatedQ = findRelatedQuestion(req.id);
                  return (
                    <li key={req.id} className="space-y-1.5 p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-medium text-foreground">
                          {req.title}
                        </span>
                        <Badge variant="unclear">Needs clarification</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {req.clarificationNeeded || req.statement}
                      </p>
                      {relatedQ ? (
                        <p className="text-[11px] text-slate-600">
                          <span className="font-medium text-foreground">Question:</span>{" "}
                          {relatedQ}
                        </p>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => onSetDecision(req.id, "excluded")}
                        className="cursor-pointer text-xs text-muted-foreground hover:text-missing-text"
                      >
                        Exclude
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <XCircle className="h-4 w-4 text-missing" aria-hidden="true" />
              <h4 className="text-sm font-semibold text-foreground">
                Not included ({excluded.length})
              </h4>
            </div>
            {excluded.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No features explicitly excluded.
              </p>
            ) : (
              <ul className="divide-y divide-border rounded-md border border-border">
                {excluded.map((req) => (
                  <li key={req.id} className="space-y-1 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium text-foreground">
                        {req.title}
                      </span>
                      <Badge variant="missing">Excluded</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">{req.statement}</p>
                    <button
                      type="button"
                      onClick={() => onSetDecision(req.id, "conditional")}
                      className="cursor-pointer text-xs text-muted-foreground hover:text-foreground"
                    >
                      Move back for review
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* D. PROJECT CONSTRAINTS & PREFERENCES (separate from deliverables!) */}
      <div className="mt-6 border-t border-border pt-5">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <h4 className="text-sm font-semibold text-foreground">
            Project requirements and constraints ({constraints.length})
          </h4>
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Deadlines, budgets, required technologies, and design preferences are tracked
          separately &mdash; they are not features or deliverables to build.
        </p>
        {constraints.length === 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">
            No separate constraints or technology preferences recorded.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-border rounded-md border border-border">
            {constraints.map((req) => (
              <li
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
              >
                <div>
                  <span className="font-semibold text-foreground">
                    {REQUIREMENT_KIND_LABEL[inferRequirementKind(req)]}:
                  </span>{" "}
                  <span className="text-slate-700">{req.statement}</span>
                </div>
                <Badge
                  variant={req.classification === "confirmed" ? "confirmed" : "unclear"}
                >
                  {req.classification === "confirmed"
                    ? "Client specified"
                    : "Needs clarification"}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Single expandable decision history toggle */}
      {history.length > 0 ? (
        <div className="mt-5 border-t border-border pt-3">
          <button
            type="button"
            onClick={() => setShowHistory((prev) => !prev)}
            className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
            aria-expanded={showHistory}
          >
            {showHistory ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            View decision history ({history.length})
          </button>
          {showHistory ? (
            <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
              {history.map((entry) => (
                <li key={`${entry.requirementId}-${entry.updatedAt}`}>
                  <span className="font-medium text-foreground">
                    {entry.requirementId}
                  </span>{" "}
                  &rarr; {entry.decision} (
                  {new Date(entry.updatedAt).toLocaleString()})
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
