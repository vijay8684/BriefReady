"use client";

import { useState } from "react";
import { Check, CircleHelp, Pencil, Plus, Trash2, X } from "lucide-react";
import type { ImpactLevel, MissingDecisionItem } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/shared/CopyButton";
import { formatMissingDecisionsSection } from "@/lib/utils/format-brief";
import { createId } from "@/lib/utils/id";

interface MissingDecisionsProps {
  items: MissingDecisionItem[];
  onUpdate: (updated: MissingDecisionItem) => void;
  onAdd: (item: MissingDecisionItem) => void;
  onDelete: (id: string) => void;
}

export function MissingDecisions({
  items,
  onUpdate,
  onAdd,
  onDelete,
}: MissingDecisionsProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [topic, setTopic] = useState("");
  const [description, setDescription] = useState("");
  const [whyItMatters, setWhyItMatters] = useState("");
  const [impact, setImpact] = useState<ImpactLevel>("medium");
  const [category, setCategory] = useState("Scope");

  function beginEdit(item: MissingDecisionItem) {
    setAdding(false);
    setEditingId(item.id);
    setTopic(item.topic);
    setDescription(item.description);
    setWhyItMatters(item.whyItMatters);
    setImpact(item.impact);
    setCategory(item.category);
  }

  function beginAdd() {
    setEditingId(null);
    setTopic("");
    setDescription("");
    setWhyItMatters("");
    setImpact("medium");
    setCategory("Scope");
    setAdding(true);
  }

  function saveEdit(item: MissingDecisionItem) {
    if (!topic.trim() || !description.trim()) return;
    onUpdate({
      ...item,
      topic: topic.trim(),
      description: description.trim(),
      whyItMatters: whyItMatters.trim() || "Affects scoping and delivery.",
      impact,
      category: category.trim() || "Scope",
    });
    setEditingId(null);
  }

  function saveAdd() {
    if (!topic.trim() || !description.trim()) return;
    onAdd({
      id: createId("miss"),
      topic: topic.trim(),
      description: description.trim(),
      whyItMatters: whyItMatters.trim() || "Affects scoping and delivery.",
      impact,
      category: category.trim() || "Scope",
    });
    setAdding(false);
  }

  return (
    <section
      aria-labelledby="missing-heading"
      className="rounded-lg border border-border bg-surface p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-2.5">
          <CircleHelp className="h-5 w-5 text-missing" aria-hidden="true" />
          <h3 id="missing-heading" className="text-base font-semibold text-foreground">
            Missing Decisions
          </h3>
          <Badge variant="missing">{items.length}</Badge>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="secondary" size="sm" onClick={beginAdd}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add
          </Button>
          <CopyButton
            text={formatMissingDecisionsSection(items)}
            label="Copy section"
          />
        </div>
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        Relevant project decisions absent from the client&apos;s request. No supporting quotations are fabricated for missing items.
      </p>

      {adding ? (
        <div className="mt-4 space-y-3 rounded-md border border-indigo-200 bg-primary-soft/40 p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              placeholder="Decision topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm sm:col-span-2"
              aria-label="New missing decision topic"
            />
            <select
              value={impact}
              onChange={(e) => setImpact(e.target.value as ImpactLevel)}
              className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm"
              aria-label="Impact level"
            >
              <option value="high">High impact</option>
              <option value="medium">Medium impact</option>
              <option value="low">Low impact</option>
            </select>
          </div>
          <textarea
            placeholder="Describe what decision is missing..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            className="w-full rounded-md border border-border bg-surface px-3 py-1.5 text-sm"
            aria-label="New missing decision description"
          />
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              placeholder="Why it matters"
              value={whyItMatters}
              onChange={(e) => setWhyItMatters(e.target.value)}
              className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm sm:col-span-2"
              aria-label="Why this decision matters"
            />
            <input
              type="text"
              placeholder="Category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm"
              aria-label="Decision category"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={saveAdd}
              disabled={!topic.trim() || !description.trim()}
            >
              Add decision
            </Button>
          </div>
        </div>
      ) : null}

      {items.length === 0 && !adding ? (
        <div className="mt-4 rounded-md border border-dashed border-border bg-background px-4 py-6 text-center text-sm text-muted-foreground">
          No missing decisions identified.
        </div>
      ) : (
        <div className="mt-5 space-y-3.5">
          {items.map((item) => (
            <article
              key={item.id}
              className="rounded-md border border-border bg-surface p-4 sm:p-5"
            >
              {editingId === item.id ? (
                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      className="rounded-md border border-border bg-background px-3 py-1.5 text-sm sm:col-span-2"
                      aria-label="Edit missing decision topic"
                    />
                    <select
                      value={impact}
                      onChange={(e) => setImpact(e.target.value as ImpactLevel)}
                      className="rounded-md border border-border bg-background px-3 py-1.5 text-sm"
                      aria-label="Edit impact level"
                    >
                      <option value="high">High impact</option>
                      <option value="medium">Medium impact</option>
                      <option value="low">Low impact</option>
                    </select>
                  </div>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={2}
                    className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm"
                    aria-label="Edit missing decision description"
                  />
                  <div className="grid gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      value={whyItMatters}
                      onChange={(e) => setWhyItMatters(e.target.value)}
                      className="rounded-md border border-border bg-background px-3 py-1.5 text-sm sm:col-span-2"
                      aria-label="Edit why it matters"
                    />
                    <input
                      type="text"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="rounded-md border border-border bg-background px-3 py-1.5 text-sm"
                      aria-label="Edit category"
                    />
                  </div>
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
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-semibold text-foreground">
                        {item.topic}
                      </h4>
                      <Badge
                        variant={
                          item.impact === "high"
                            ? "missing"
                            : item.impact === "medium"
                              ? "unclear"
                              : "outline"
                        }
                      >
                        {item.impact} impact
                      </Badge>
                      <Badge variant="outline">{item.category}</Badge>
                    </div>
                    <p className="mt-1.5 text-sm leading-6 text-slate-700">
                      {item.description}
                    </p>
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">Why it matters:</span>{" "}
                      {item.whyItMatters}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => beginEdit(item)}
                      aria-label={`Edit ${item.topic}`}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => onDelete(item.id)}
                      aria-label={`Delete ${item.topic}`}
                      className="text-muted-foreground hover:bg-missing-bg hover:text-missing-text"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
