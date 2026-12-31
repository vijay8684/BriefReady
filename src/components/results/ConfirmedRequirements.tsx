"use client";

import { CheckCircle2 } from "lucide-react";
import type { RequirementItem } from "@/types";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/shared/CopyButton";
import { formatRequirementsSection } from "@/lib/utils/format-brief";
import { RequirementEditorRow } from "@/components/results/RequirementEditorRow";

interface ConfirmedRequirementsProps {
  items: RequirementItem[];
  onUpdate: (updated: RequirementItem) => void;
  onDelete: (id: string) => void;
  onMoveToUnclear: (id: string) => void;
}

export function ConfirmedRequirements({
  items,
  onUpdate,
  onDelete,
  onMoveToUnclear,
}: ConfirmedRequirementsProps) {
  return (
    <section
      aria-labelledby="confirmed-heading"
      className="rounded-lg border border-border bg-surface p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-2.5">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-confirmed" aria-hidden="true" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 id="confirmed-heading" className="text-base font-semibold text-foreground">
                Confirmed &mdash; Clearly requested
              </h3>
              <Badge variant="confirmed">{items.length}</Badge>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              The client explicitly requested these items, and their supporting evidence has been checked.
            </p>
          </div>
        </div>
        <CopyButton
          text={formatRequirementsSection(
            `Confirmed Requirements (${items.length})`,
            items
          )}
          label="Copy"
        />
      </div>

      {items.length === 0 ? (
        <div className="mt-4 rounded-md border border-dashed border-border bg-background px-4 py-6 text-center text-sm text-muted-foreground">
          No clearly confirmed items yet. Items that still need detail appear below under Unclear.
        </div>
      ) : (
        <div className="mt-2 divide-y divide-border">
          {items.map((item) => (
            <RequirementEditorRow
              key={item.id}
              item={item}
              variant="confirmed"
              onUpdate={onUpdate}
              onDelete={onDelete}
              onMoveToUnclear={onMoveToUnclear}
            />
          ))}
        </div>
      )}
    </section>
  );
}
