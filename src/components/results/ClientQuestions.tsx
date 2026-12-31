"use client";

import { useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  MessageCircleQuestion,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type { ClientQuestionItem, PriorityLevel } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/shared/CopyButton";
import { formatClientQuestionsSection } from "@/lib/utils/format-brief";
import { createId } from "@/lib/utils/id";

interface ClientQuestionsProps {
  items: ClientQuestionItem[];
  onUpdate: (updated: ClientQuestionItem) => void;
  onAdd: (item: ClientQuestionItem) => void;
  onDelete: (id: string) => void;
}

export function ClientQuestions({
  items,
  onUpdate,
  onAdd,
  onDelete,
}: ClientQuestionsProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [showLowerPriority, setShowLowerPriority] = useState(false);
  const [question, setQuestion] = useState("");
  const [rationale, setRationale] = useState("");
  const [priority, setPriority] = useState<PriorityLevel>("medium");
  const [blocking, setBlocking] = useState(false);

  function beginEdit(item: ClientQuestionItem) {
    setAdding(false);
    setEditingId(item.id);
    setQuestion(item.question);
    setRationale(item.rationale);
    setPriority(item.priority);
    setBlocking(item.blocking);
  }

  function beginAdd() {
    setEditingId(null);
    setQuestion("");
    setRationale("");
    setPriority("medium");
    setBlocking(false);
    setAdding(true);
  }

  function saveEdit(item: ClientQuestionItem) {
    if (!question.trim()) return;
    onUpdate({
      ...item,
      question: question.trim(),
      rationale: rationale.trim() || "Clarifies project scope before delivery.",
      priority,
      blocking,
    });
    setEditingId(null);
  }

  function saveAdd() {
    if (!question.trim()) return;
    const defaultScore = priority === "high" ? 80 : priority === "medium" ? 55 : 30;
    onAdd({
      id: createId("q"),
      question: question.trim(),
      rationale: rationale.trim() || "Clarifies project scope before delivery.",
      relatedType: "missing_decision",
      relatedIds: [],
      priority,
      priorityScore: blocking ? Math.min(100, defaultScore + 15) : defaultScore,
      blocking,
      impact: priority,
      uncertainty: "high",
    });
    if (priority !== "high" && !blocking) {
      setShowLowerPriority(true);
    }
    setAdding(false);
  }

  const highPriorityItems = items.filter(
    (item) => item.priority === "high" || item.blocking
  );
  const lowerPriorityItems = items.filter(
    (item) => item.priority !== "high" && !item.blocking
  );

  // If there are no high-priority questions, show everything immediately.
  const collapseLower =
    highPriorityItems.length > 0 && lowerPriorityItems.length > 0;
  const visibleItems =
    !collapseLower || showLowerPriority ? items : highPriorityItems;

  return (
    <section
      aria-labelledby="questions-heading"
      className="rounded-lg border border-border bg-surface p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-2.5">
          <MessageCircleQuestion
            className="h-5 w-5 text-primary"
            aria-hidden="true"
          />
          <h3 id="questions-heading" className="text-base font-semibold text-foreground">
            Prioritised Client Questions
          </h3>
          <Badge variant="accent">{items.length}</Badge>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="secondary" size="sm" onClick={beginAdd}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add
          </Button>
          <CopyButton
            text={formatClientQuestionsSection(items)}
            label="Copy questions"
          />
        </div>
      </div>

      <p className="mt-3 text-xs leading-5 text-muted-foreground">
        Generated from this request and ordered with a decision-support heuristic (impact, uncertainty, and whether the answer blocks scoping or kickoff).
      </p>

      {adding ? (
        <div className="mt-4 space-y-3 rounded-md border border-indigo-200 bg-primary-soft/40 p-4">
          <textarea
            placeholder="Write a clear, non-leading question for the client..."
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            rows={2}
            className="w-full rounded-md border border-border bg-surface px-3 py-1.5 text-sm"
            aria-label="New client question"
          />
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              placeholder="Why this question matters"
              value={rationale}
              onChange={(e) => setRationale(e.target.value)}
              className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm sm:col-span-2"
              aria-label="Question rationale"
            />
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as PriorityLevel)}
              className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm"
              aria-label="Question priority"
            >
              <option value="high">High priority</option>
              <option value="medium">Medium priority</option>
              <option value="low">Low priority</option>
            </select>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-foreground">
            <input
              type="checkbox"
              checked={blocking}
              onChange={(e) => setBlocking(e.target.checked)}
              className="h-3.5 w-3.5 accent-primary"
            />
            Blocks project progress or kickoff
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={saveAdd} disabled={!question.trim()}>
              Add question
            </Button>
          </div>
        </div>
      ) : null}

      {items.length === 0 && !adding ? (
        <div className="mt-4 rounded-md border border-dashed border-border bg-background px-4 py-6 text-center text-sm text-muted-foreground">
          No client questions generated.
        </div>
      ) : (
        <>
          <ol className="mt-5 space-y-3.5">
            {visibleItems.map((item, idx) => {
              const isLower = item.priority !== "high" && !item.blocking;
              return (
                <li
                  key={item.id}
                  className={
                    isLower
                      ? "rounded-md border border-border bg-background/60 p-3.5 sm:px-4"
                      : "rounded-md border border-border bg-surface p-4 sm:p-5"
                  }
                >
                  {editingId === item.id ? (
                    <div className="space-y-3">
                      <textarea
                        value={question}
                        onChange={(e) => setQuestion(e.target.value)}
                        rows={2}
                        className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm"
                        aria-label="Edit client question"
                      />
                      <div className="grid gap-3 sm:grid-cols-3">
                        <input
                          type="text"
                          value={rationale}
                          onChange={(e) => setRationale(e.target.value)}
                          className="rounded-md border border-border bg-background px-3 py-1.5 text-sm sm:col-span-2"
                          aria-label="Edit question rationale"
                        />
                        <select
                          value={priority}
                          onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                          className="rounded-md border border-border bg-background px-3 py-1.5 text-sm"
                          aria-label="Edit question priority"
                        >
                          <option value="high">High priority</option>
                          <option value="medium">Medium priority</option>
                          <option value="low">Low priority</option>
                        </select>
                      </div>
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-foreground">
                        <input
                          type="checkbox"
                          checked={blocking}
                          onChange={(e) => setBlocking(e.target.checked)}
                          className="h-3.5 w-3.5 accent-primary"
                        />
                        Blocks project progress or kickoff
                      </label>
                      <div className="flex justify-end gap-2">
                        <Button variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          Cancel
                        </Button>
                        <Button size="sm" onClick={() => saveEdit(item)}>
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          Save changes
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-sm bg-surface-subtle text-xs font-semibold tabular-nums text-foreground">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p
                            className={
                              isLower
                                ? "text-sm font-medium leading-5 text-foreground"
                                : "text-sm font-semibold leading-6 text-foreground"
                            }
                          >
                            {item.question}
                          </p>
                          <p className="mt-1 text-xs leading-5 text-muted-foreground">
                            {item.rationale}
                          </p>
                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            <Badge
                              variant={
                                item.priority === "high"
                                  ? "missing"
                                  : item.priority === "medium"
                                    ? "unclear"
                                    : "outline"
                              }
                            >
                              {item.priority} priority
                            </Badge>
                            {item.blocking ? <Badge variant="missing">Blocking</Badge> : null}
                            <Badge variant="outline">
                              {item.relatedType === "contradiction"
                                ? "Contradiction"
                                : item.relatedType === "unclear_requirement"
                                  ? "Unclear requirement"
                                  : "Missing decision"}
                            </Badge>
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1 self-end sm:self-start">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => beginEdit(item)}
                          aria-label={`Edit question ${idx + 1}`}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => onDelete(item.id)}
                          aria-label={`Delete question ${idx + 1}`}
                          className="text-muted-foreground hover:bg-missing-bg hover:text-missing-text"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>

          {collapseLower ? (
            <div className="mt-4 border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setShowLowerPriority((prev) => !prev)}
                className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                aria-expanded={showLowerPriority}
              >
                {showLowerPriority ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {showLowerPriority
                  ? "Hide lower-priority questions"
                  : `Show ${lowerPriorityItems.length} lower-priority question${lowerPriorityItems.length === 1 ? "" : "s"}`}
              </button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
