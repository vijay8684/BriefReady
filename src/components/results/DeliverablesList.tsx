"use client";

import { useState } from "react";
import { Check, ClipboardList, Pencil, Plus, Trash2, X } from "lucide-react";
import type { DeliverableItem, DeliverableStatus } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/shared/CopyButton";
import { formatDeliverablesSection } from "@/lib/utils/format-brief";
import { createId } from "@/lib/utils/id";
import { cn } from "@/lib/utils/cn";

interface DeliverablesListProps {
  items: DeliverableItem[];
  onUpdate: (updated: DeliverableItem) => void;
  onAdd: (item: DeliverableItem) => void;
  onDelete: (id: string) => void;
}

export function DeliverablesList({
  items,
  onUpdate,
  onAdd,
  onDelete,
}: DeliverablesListProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<DeliverableStatus>("included");

  function beginEdit(item: DeliverableItem) {
    setAdding(false);
    setEditingId(item.id);
    setTitle(item.title);
    setDescription(item.description);
    setStatus(item.status);
  }

  function beginAdd() {
    setEditingId(null);
    setTitle("");
    setDescription("");
    setStatus("included");
    setAdding(true);
  }

  function saveEdit(item: DeliverableItem) {
    if (!title.trim()) return;
    onUpdate({
      ...item,
      title: title.trim(),
      description: description.trim() || "Scope deliverable.",
      status,
    });
    setEditingId(null);
  }

  function saveAdd() {
    if (!title.trim()) return;
    onAdd({
      id: createId("del"),
      title: title.trim(),
      description: description.trim() || "Scope deliverable.",
      status,
      linkedRequirementIds: [],
      completed: false,
    });
    setAdding(false);
  }

  const completedCount = items.filter((item) => item.completed).length;

  return (
    <section
      aria-labelledby="deliverables-heading"
      className="rounded-lg border border-border bg-surface p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-2.5">
          <ClipboardList className="h-5 w-5 text-primary" aria-hidden="true" />
          <h3
            id="deliverables-heading"
            className="text-base font-semibold text-foreground"
          >
            Deliverables Checklist
          </h3>
          <Badge variant="default">
            {completedCount}/{items.length} checked
          </Badge>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="secondary" size="sm" onClick={beginAdd}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add
          </Button>
          <CopyButton
            text={formatDeliverablesSection(items)}
            label="Copy section"
          />
        </div>
      </div>

      {adding ? (
        <div className="mt-4 space-y-3 rounded-md border border-indigo-200 bg-primary-soft/40 p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              placeholder="Deliverable title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm sm:col-span-2"
              aria-label="New deliverable title"
            />
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as DeliverableStatus)}
              className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm"
              aria-label="Deliverable status"
            >
              <option value="included">Included</option>
              <option value="conditional">Conditional</option>
            </select>
          </div>
          <input
            type="text"
            placeholder="Short deliverable description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-md border border-border bg-surface px-3 py-1.5 text-sm"
            aria-label="New deliverable description"
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={saveAdd} disabled={!title.trim()}>
              Add deliverable
            </Button>
          </div>
        </div>
      ) : null}

      {items.length === 0 && !adding ? (
        <div className="mt-4 rounded-md border border-dashed border-border bg-background px-4 py-6 text-center text-sm text-muted-foreground">
          No deliverables extracted.
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {items.map((item) => (
            <li key={item.id} className="py-3 first:pt-2 last:pb-0">
              {editingId === item.id ? (
                <div className="space-y-3 rounded-md border border-border bg-background p-3">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm sm:col-span-2"
                      aria-label="Edit deliverable title"
                    />
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as DeliverableStatus)}
                      className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm"
                      aria-label="Edit deliverable status"
                    >
                      <option value="included">Included</option>
                      <option value="conditional">Conditional</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full rounded-md border border-border bg-surface px-3 py-1.5 text-sm"
                    aria-label="Edit deliverable description"
                  />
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
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={item.completed}
                    onChange={() => onUpdate({ ...item, completed: !item.completed })}
                    aria-label={`Mark ${item.title} as complete`}
                    className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded-sm border-border-strong accent-primary"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "text-sm font-medium text-foreground",
                          item.completed && "text-muted-foreground line-through"
                        )}
                      >
                        {item.title}
                      </span>
                      <Badge
                        variant={item.status === "conditional" ? "unclear" : "outline"}
                      >
                        {item.status === "conditional" ? "Conditional" : "Included"}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                      {item.description}
                    </p>
                    {item.traceabilityNote ? (
                      <p className="mt-1 text-[11px] text-unclear-text">
                        {item.traceabilityNote}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => beginEdit(item)}
                      aria-label={`Edit ${item.title}`}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => onDelete(item.id)}
                      aria-label={`Delete ${item.title}`}
                      className="text-muted-foreground hover:bg-missing-bg hover:text-missing-text"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
