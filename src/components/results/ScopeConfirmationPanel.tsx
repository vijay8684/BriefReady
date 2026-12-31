"use client";

import { useMemo } from "react";
import { CheckCircle2, ClipboardCheck, ShieldAlert, XCircle } from "lucide-react";
import type { BriefAnalysisResult, RequirementItem } from "@/types";
import type {
  ScopeApprovalRecord,
  ScopeDecision,
} from "@/features/execution-plan/types/plan";
import { Badge } from "@/components/ui/badge";
import { findNegationCue } from "@/lib/utils/negation";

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
  const { included, conditional, excluded } = useMemo(() => {
    const inc: RequirementItem[] = [];
    const cond: RequirementItem[] = [];
    const exc: RequirementItem[] = [];

    for (const req of [
      ...analysis.confirmedRequirements,
      ...analysis.unclearRequirements,
    ]) {
      const decision = approvals[req.id]?.decision;
      if (decision === "excluded") {
        exc.push(req);
      } else if (decision === "conditional") {
        cond.push(req);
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
        cond.push(req);
      }
    }

    return { included: inc, conditional: cond, excluded: exc };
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

  return (
    <section
      aria-labelledby="scope-confirm-heading"
      className="rounded-lg border border-border bg-surface p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-2.5">
          <ClipboardCheck className="h-5 w-5 text-primary" aria-hidden="true" />
          <div>
            <h3
              id="scope-confirm-heading"
              className="text-base font-semibold text-foreground"
            >
              Confirm Project Scope
            </h3>
            <p className="text-xs text-muted-foreground">
              Evidence classification and commercial scope approval are tracked
              separately. Client answers never auto-promote Unclear items to Confirmed.
            </p>
          </div>
        </div>
        <Badge variant={approvedCount > 0 ? "confirmed" : "outline"}>
          {approvedCount}/{included.length} approved
        </Badge>
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-2">
        {/* A. Included Scope */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-confirmed" aria-hidden="true" />
            <h4 className="text-sm font-semibold text-foreground">
              Included scope ({included.length})
            </h4>
          </div>
          {included.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No verified requirements currently assigned to included scope.
            </p>
          ) : (
            <ul className="divide-y divide-border rounded-md border border-border">
              {included.map((req) => {
                const isApproved = approvals[req.id]?.decision === "included";
                const isEvidenceConfirmed =
                  req.classification === "confirmed" && !req.evidenceStale;
                return (
                  <li key={req.id} className="space-y-1.5 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium text-foreground">
                        {req.title}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={isEvidenceConfirmed ? "confirmed" : "unclear"}>
                          {isEvidenceConfirmed ? "Evidence verified" : "Manual inclusion"}
                        </Badge>
                        {isApproved ? (
                          <Badge variant="accent">Approved</Badge>
                        ) : (
                          <Badge variant="outline">Awaiting approval</Badge>
                        )}
                      </div>
                    </div>
                    <p className="text-xs leading-5 text-muted-foreground">
                      {req.statement}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                      {!isApproved ? (
                        <button
                          type="button"
                          onClick={() => onSetDecision(req.id, "included")}
                          className="cursor-pointer font-medium text-primary hover:underline"
                        >
                          Approve for build
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => onSetDecision(req.id, "conditional")}
                        className="cursor-pointer text-muted-foreground hover:text-unclear-text"
                      >
                        Move to conditional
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

        {/* B. Conditional + C. Excluded */}
        <div className="space-y-6">
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-unclear" aria-hidden="true" />
              <h4 className="text-sm font-semibold text-foreground">
                Conditional scope ({conditional.length})
              </h4>
            </div>
            {conditional.length === 0 ? (
              <p className="text-xs text-muted-foreground">None.</p>
            ) : (
              <ul className="divide-y divide-border rounded-md border border-border">
                {conditional.map((req) => (
                  <li key={req.id} className="space-y-1 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium text-foreground">
                        {req.title}
                      </span>
                      <Badge variant="unclear">Conditional</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">{req.statement}</p>
                    <div className="flex items-center gap-3 pt-1 text-xs">
                      <button
                        type="button"
                        onClick={() => onSetDecision(req.id, "excluded")}
                        className="cursor-pointer text-muted-foreground hover:text-missing-text"
                      >
                        Mark excluded
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <XCircle className="h-4 w-4 text-missing" aria-hidden="true" />
              <h4 className="text-sm font-semibold text-foreground">
                Excluded scope ({excluded.length})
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
                      Move to conditional
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* D. Pending Decisions & E. Deliverables summary */}
      <div className="mt-6 grid gap-6 border-t border-border pt-5 lg:grid-cols-2">
        <div>
          <h4 className="text-sm font-semibold text-foreground">
            Pending decisions ({analysis.missingDecisions.length})
          </h4>
          {analysis.missingDecisions.length === 0 ? (
            <p className="mt-1.5 text-xs text-muted-foreground">
              No unresolved missing decisions.
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
              {analysis.missingDecisions.map((m) => (
                <li key={m.id} className="flex items-start justify-between gap-2">
                  <span>{m.topic}</span>
                  <Badge
                    variant={
                      m.impact === "high"
                        ? "missing"
                        : m.impact === "medium"
                          ? "unclear"
                          : "outline"
                    }
                  >
                    {m.impact}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h4 className="text-sm font-semibold text-foreground">
            Deliverables traceability ({analysis.deliverables.length})
          </h4>
          {analysis.deliverables.length === 0 ? (
            <p className="mt-1.5 text-xs text-muted-foreground">
              No deliverables linked.
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
              {analysis.deliverables.map((d) => (
                <li key={d.id} className="flex items-start justify-between gap-2">
                  <span>
                    {d.title}{" "}
                    <span className="text-muted-foreground">
                      ({d.linkedRequirementIds.join(", ") || "unlinked"})
                    </span>
                  </span>
                  <Badge variant={d.status === "included" ? "confirmed" : "unclear"}>
                    {d.status}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Preserved human decision history */}
      {history.length > 0 ? (
        <div className="mt-5 border-t border-border pt-4">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Scope approval history ({history.length})
          </h4>
          <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
            {history.slice(0, 8).map((entry) => (
              <li key={`${entry.requirementId}-${entry.updatedAt}`}>
                <span className="font-medium text-foreground">
                  {entry.requirementId}
                </span>{" "}
                &rarr; {entry.decision} (
                {new Date(entry.updatedAt).toLocaleTimeString()})
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
