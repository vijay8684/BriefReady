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
          <CheckCircle2 className="h-5 w-5 text-confirmed" aria-hidden="true" />
          <h3 id="confirmed-heading" className="text-base font-semibold text-foreground">
            Confirmed Requirements
          </h3>
          <Badge variant="confirmed">{items.length}</Badge>
        </div>
        <CopyButton
          text={formatRequirementsSection(
            `Confirmed Requirements (${items.length})`,
            items
          )}
          label="Copy section"
        />
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        Explicitly stated in the original client request and verified with both source matching and semantic support checks.
      </p>

      {items.length === 0 ? (
        <div className="mt-4 rounded-md border border-dashed border-border bg-background px-4 py-6 text-center text-sm text-muted-foreground">
          No confirmed requirements remain. Items downgraded due to insufficient evidence appear in Unclear Requirements.
        </div>
      ) : (
        <div className="mt-4 divide-y divide-border">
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
