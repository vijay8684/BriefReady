"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  Check,
  CheckCircle2,
  Pencil,
  Quote,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import type { RequirementItem } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";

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
    const isNowStale = statementChanged;

    onUpdate({
      ...item,
      title: cleanTitle,
      statement: cleanStatement,
      originalStatement: baselineStatement,
      category: category.trim() || "Scope",
      evidenceStale: isNowStale,
      editedAt: isNowStale ? new Date().toISOString() : item.editedAt,
      downgradeReason: isNowStale
        ? "Statement edited by user — previous evidence verification no longer applies to the edited text."
        : item.evidenceStale
          ? undefined
          : item.downgradeReason,
      clarificationNeeded: isNowStale
        ? clarification.trim() || "Edited — evidence review required."
        : variant === "unclear"
          ? clarification.trim() || undefined
          : item.clarificationNeeded,
    });
    setEditing(false);
  }

  const isQuoteVerified = item.evidence.sourceSpan.verified;
  const semanticStatus = item.evidence.semanticSupport.status;
  const isFallbackCheck =
    item.evidence.semanticSupport.checkedBy === "heuristic_fallback";
  const isStale = Boolean(item.evidenceStale);
  const isManuallyAccepted = item.manualDecision === "accepted";

  const semanticLabel = isFallbackCheck && semanticStatus !== "unsupported"
    ? "Not independently verified"
    : semanticStatus === "unsupported"
      ? "Semantically unsupported"
      : `Semantic: ${semanticStatus}`;

  return (
    <article
      className="rounded-md border border-border bg-surface p-4 sm:p-5 transition-colors hover:border-border-strong"
      data-testid={`requirement-${variant}-${item.id}`}
    >
      {editing ? (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:border-primary focus:bg-surface"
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
                className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:border-primary focus:bg-surface"
                aria-label="Edit requirement category"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Requirement statement
            </label>
            <textarea
              value={statement}
              onChange={(e) => setStatement(e.target.value)}
              rows={2}
              className="w-full resize-y rounded-md border border-border bg-background px-3 py-1.5 text-sm leading-relaxed text-foreground focus:border-primary focus:bg-surface"
              aria-label="Edit requirement statement"
            />
            {variant === "confirmed" ? (
              <p className="mt-1 text-[11px] text-muted-foreground">
                Editing the statement text clears active evidence verification and moves the item to Unclear for review. Editing only title or category preserves verification.
              </p>
            ) : null}
          </div>
          {variant === "unclear" ? (
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Clarification needed
              </label>
              <input
                type="text"
                value={clarification}
                onChange={(e) => setClarification(e.target.value)}
                className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:border-primary focus:bg-surface"
                aria-label="Edit clarification needed"
              />
            </div>
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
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
        <>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-semibold text-foreground">
                  {item.title}
                </h4>
                <Badge variant="outline">{item.category}</Badge>
                {isStale ? (
                  <Badge variant="unclear">
                    Edited &mdash; evidence review required
                  </Badge>
                ) : item.originalClassification !== item.classification &&
                  item.downgradeReason ? (
                  <Badge variant="unclear">Downgraded from confirmed</Badge>
                ) : null}
                {isManuallyAccepted ? (
                  <Badge variant="accent">
                    <UserCheck className="h-3 w-3" aria-hidden="true" />
                    Manual decision: accepted
                  </Badge>
                ) : null}
              </div>
              <p className="mt-1.5 text-sm leading-6 text-slate-700">
                {item.statement}
              </p>
              {isStale &&
              item.originalStatement &&
              item.originalStatement !== item.statement ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">
                    Original AI statement:
                  </span>{" "}
                  {item.originalStatement}
                </p>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {variant === "confirmed" && onMoveToUnclear ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onMoveToUnclear(item.id)}
                  title="Move to Unclear Requirements"
                >
                  <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Mark unclear</span>
                </Button>
              ) : null}
              {variant === "unclear" && onToggleManualAccept ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onToggleManualAccept(item.id)}
                  title="Record a manual decision without altering evidence verification status"
                >
                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">
                    {isManuallyAccepted ? "Clear manual note" : "Mark manually accepted"}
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
                title="Remove"
                className="text-muted-foreground hover:bg-missing-bg hover:text-missing-text"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>

          <blockquote
            className={cn(
              "mt-3 rounded-r-md border-l-2 bg-background px-3 py-2",
              isStale
                ? "border-unclear"
                : variant === "confirmed"
                  ? "border-confirmed"
                  : "border-unclear"
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-muted-foreground">
              <span className="inline-flex items-center gap-1 uppercase tracking-wide">
                <Quote className="h-3 w-3" aria-hidden="true" />
                {isStale
                  ? "Original supporting quotation (pre-edit)"
                  : "Supporting quotation"}
              </span>
              <span className="inline-flex flex-wrap items-center gap-2">
                {isQuoteVerified ? (
                  <span
                    className={cn(
                      "inline-flex items-center gap-1",
                      isStale ? "text-muted-foreground" : "text-confirmed-text"
                    )}
                  >
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    {isStale ? "Original source matched" : "Source verified"} (
                    {item.evidence.sourceSpan.matchType} &middot; chars{" "}
                    {item.evidence.sourceSpan.start}&ndash;{item.evidence.sourceSpan.end})
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-missing-text">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    Quote not matched in source
                  </span>
                )}
                <span aria-hidden="true">&middot;</span>
                {isStale ? (
                  <span
                    className="text-unclear-text"
                    title={`Previous semantic verdict before edit: ${semanticStatus} — ${item.evidence.semanticSupport.rationale}`}
                  >
                    Re-verification required (prior: {semanticStatus})
                  </span>
                ) : (
                  <span
                    className={cn(
                      semanticStatus === "unsupported"
                        ? "text-missing-text"
                        : isFallbackCheck
                          ? "text-unclear-text"
                          : semanticStatus === "supported"
                            ? "text-confirmed-text"
                            : "text-unclear-text"
                    )}
                    title={item.evidence.semanticSupport.rationale}
                  >
                    {semanticLabel}
                  </span>
                )}
              </span>
            </div>
            <p className="mt-1 text-xs leading-5 text-foreground italic">
              &ldquo;{item.evidence.quote}&rdquo;
            </p>
          </blockquote>

          {item.clarificationNeeded ? (
            <p className="mt-2.5 text-xs text-unclear-text">
              <span className="font-semibold">Clarification needed:</span>{" "}
              {item.clarificationNeeded}
            </p>
          ) : null}

          {item.downgradeReason ? (
            <p className="mt-1.5 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Verification note:</span>{" "}
              {item.downgradeReason}
            </p>
          ) : null}
        </>
      )}
    </article>
  );
}
