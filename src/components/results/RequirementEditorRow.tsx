"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Pencil,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import type { RequirementItem } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";
import {
  REQUIREMENT_KIND_LABEL,
  inferRequirementKind,
} from "@/lib/utils/requirement-kind";

interface RequirementEditorRowProps {
  item: RequirementItem;
  variant: "confirmed" | "unclear";
  onUpdate: (updated: RequirementItem) => void;
  onDelete: (id: string) => void;
  onMoveToUnclear?: (id: string) => void;
  onToggleManualAccept?: (id: string) => void;
}

export function RequirementEditorRow({
  item,
  variant,
  onUpdate,
  onDelete,
  onMoveToUnclear,
  onToggleManualAccept,
}: RequirementEditorRowProps) {
  const [editing, setEditing] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [title, setTitle] = useState(item.title);
  const [statement, setStatement] = useState(item.statement);
  const [category, setCategory] = useState(item.category);
  const [clarification, setClarification] = useState(item.clarificationNeeded ?? "");

  function startEdit() {
    setTitle(item.title);
    setStatement(item.statement);
    setCategory(item.category);
    setClarification(item.clarificationNeeded ?? "");
    setEditing(true);
  }

  function saveEdit() {
    const cleanTitle = title.trim();
    const cleanStatement = statement.trim();
    if (!cleanTitle || !cleanStatement) return;

    const baselineStatement = (item.originalStatement ?? item.statement).trim();
    const statementChanged = cleanStatement !== baselineStatement;

    onUpdate({
      ...item,
      title: cleanTitle,
      statement: cleanStatement,
      originalStatement: baselineStatement,
      category: category.trim() || "Scope",
      evidenceStale: statementChanged,
      editedAt: statementChanged ? new Date().toISOString() : item.editedAt,
      downgradeReason: statementChanged
        ? "Statement edited by user — previous evidence verification no longer applies to the edited text."
        : item.evidenceStale
          ? undefined
          : item.downgradeReason,
      clarificationNeeded: statementChanged
        ? clarification.trim() || "Edited — evidence review required."
        : variant === "unclear"
          ? clarification.trim() || undefined
          : item.clarificationNeeded,
    });
    setEditing(false);
  }

  const kind = inferRequirementKind(item);
  const isQuoteVerified = item.evidence.sourceSpan.verified;
  const semanticStatus = item.evidence.semanticSupport.status;
  const isFallbackCheck =
    item.evidence.semanticSupport.checkedBy === "heuristic_fallback";
  const isStale = Boolean(item.evidenceStale);
  const isManuallyAccepted = item.manualDecision === "accepted";

  // Single compact status pill
  let statusBadge: { label: string; variant: "confirmed" | "unclear" | "missing" };
  if (isStale) {
    statusBadge = {
      label: "Edited — evidence review required",
      variant: "unclear",
    };
  } else if (semanticStatus === "unsupported") {
    statusBadge = { label: "Semantically unsupported", variant: "missing" };
  } else if (isFallbackCheck) {
    statusBadge = { label: "Not independently verified", variant: "unclear" };
  } else if (isQuoteVerified && semanticStatus === "supported") {
    statusBadge = { label: "Evidence verified", variant: "confirmed" };
  } else {
    statusBadge = { label: "Needs review", variant: "unclear" };
  }

  return (
    <article
      className="py-4 first:pt-2 last:pb-0"
      data-testid={`requirement-${variant}-${item.id}`}
    >
      {editing ? (
        <div className="space-y-3 rounded-md border border-border bg-background p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-md border border-border bg-surface px-3 py-1.5 text-sm text-foreground focus:border-primary"
                aria-label="Edit requirement title"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Category
              </label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-md border border-border bg-surface px-3 py-1.5 text-sm text-foreground focus:border-primary"
                aria-label="Edit requirement category"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Description
            </label>
            <textarea
              value={statement}
              onChange={(e) => setStatement(e.target.value)}
              rows={2}
              className="w-full resize-y rounded-md border border-border bg-surface px-3 py-1.5 text-sm leading-relaxed text-foreground focus:border-primary"
              aria-label="Edit requirement statement"
            />
            {variant === "confirmed" ? (
              <p className="mt-1 text-[11px] text-muted-foreground">
                Editing the description clears active verification and moves this item to Unclear for review. Editing only the title or category preserves verification.
              </p>
            ) : null}
          </div>
          {variant === "unclear" ? (
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                What needs clarification
              </label>
              <input
                type="text"
                value={clarification}
                onChange={(e) => setClarification(e.target.value)}
                className="w-full rounded-md border border-border bg-surface px-3 py-1.5 text-sm text-foreground focus:border-primary"
                aria-label="Edit clarification needed"
              />
            </div>
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={saveEdit}
              disabled={!title.trim() || !statement.trim()}
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Save changes
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-semibold text-foreground">
                  {item.title}
                </h4>
                <Badge variant={statusBadge.variant}>
                  {statusBadge.variant === "confirmed" ? (
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  )}
                  {statusBadge.label}
                </Badge>
                {kind !== "feature" ? (
                  <span className="text-[11px] font-medium text-muted-foreground">
                    {REQUIREMENT_KIND_LABEL[kind]}
                  </span>
                ) : null}
                {isManuallyAccepted ? (
                  <Badge variant="accent">
                    <UserCheck className="h-3 w-3" aria-hidden="true" />
                    Manual decision: accepted
                  </Badge>
                ) : null}
              </div>
              <p className="mt-1 text-sm leading-6 text-slate-700">
                {item.statement}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-0.5 self-end sm:self-start">
              {variant === "confirmed" && onMoveToUnclear ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onMoveToUnclear(item.id)}
                  title="Move to Unclear — Needs clarification"
                >
                  <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden md:inline">Mark unclear</span>
                </Button>
              ) : null}
              {variant === "unclear" && onToggleManualAccept ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onToggleManualAccept(item.id)}
                  title="Record manual acceptance without changing evidence classification"
                >
                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden md:inline">
                    {isManuallyAccepted ? "Clear note" : "Mark manually accepted"}
                  </span>
                </Button>
              ) : null}
              <Button
                variant="ghost"
                size="icon"
                onClick={startEdit}
                aria-label={`Edit ${item.title}`}
                title="Edit"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => onDelete(item.id)}
                aria-label={`Delete ${item.title}`}
                title="Delete"
                className="text-muted-foreground hover:bg-missing-bg hover:text-missing-text"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>

          <blockquote
            className={cn(
              "rounded-r-md border-l-2 bg-background px-3 py-1.5 text-xs leading-5 text-slate-700 italic",
              isStale
                ? "border-unclear"
                : variant === "confirmed"
                  ? "border-confirmed"
                  : "border-unclear"
            )}
          >
            {isStale ? (
              <span className="mr-1.5 not-italic font-medium text-muted-foreground">
                Original supporting quotation (pre-edit):
              </span>
            ) : null}
            &ldquo;{item.evidence.quote}&rdquo;
          </blockquote>

          {variant === "unclear" && item.clarificationNeeded ? (
            <p className="text-xs leading-5 text-unclear-text">
              <span className="font-semibold">What needs clarification:</span>{" "}
              {item.clarificationNeeded}
            </p>
          ) : null}

          <button
            type="button"
            onClick={() => setShowDetails((prev) => !prev)}
            className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
            aria-expanded={showDetails}
          >
            {showDetails ? (
              <ChevronUp className="h-3 w-3" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3 w-3" aria-hidden="true" />
            )}
            Evidence details
          </button>

          {showDetails ? (
            <div className="space-y-1 rounded-md border border-border bg-background px-3 py-2 text-[11px] text-muted-foreground">
              <p>
                <strong className="text-foreground">Source match:</strong>{" "}
                {isQuoteVerified
                  ? `Verified (${item.evidence.sourceSpan.matchType}, chars ${item.evidence.sourceSpan.start}–${item.evidence.sourceSpan.end})`
                  : "Could not be matched verbatim in original request"}
              </p>
              <p>
                <strong className="text-foreground">
                  {isStale ? "Prior semantic check (pre-edit):" : "Semantic check:"}
                </strong>{" "}
                {isStale
                  ? `Re-verification required (prior: ${semanticStatus})`
                  : `${semanticStatus} (${item.evidence.semanticSupport.checkedBy})`}
                {item.evidence.semanticSupport.rationale
                  ? ` — ${item.evidence.semanticSupport.rationale}`
                  : ""}
              </p>
              {isStale &&
              item.originalStatement &&
              item.originalStatement !== item.statement ? (
                <p>
                  <strong className="text-foreground">Original AI statement:</strong>{" "}
                  {item.originalStatement}
                </p>
              ) : null}
              {item.downgradeReason ? (
                <p>
                  <strong className="text-foreground">Verification note:</strong>{" "}
                  {item.downgradeReason}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </article>
  );
}
