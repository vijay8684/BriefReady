"use client";

import { AlertTriangle } from "lucide-react";
import type { RequirementItem } from "@/types";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/shared/CopyButton";
import { formatRequirementsSection } from "@/lib/utils/format-brief";
import { RequirementEditorRow } from "@/components/results/RequirementEditorRow";

interface UnclearRequirementsProps {
  items: RequirementItem[];
  onUpdate: (updated: RequirementItem) => void;
  onDelete: (id: string) => void;
  onToggleManualAccept: (id: string) => void;
}

export function UnclearRequirements({
  items,
  onUpdate,
  onDelete,
  onToggleManualAccept,
}: UnclearRequirementsProps) {
  return (
    <section
      aria-labelledby="unclear-heading"
      className="rounded-lg border border-border bg-surface p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-2.5">
          <AlertTriangle className="h-5 w-5 text-unclear" aria-hidden="true" />
          <h3 id="unclear-heading" className="text-base font-semibold text-foreground">
            Unclear Requirements
          </h3>
          <Badge variant="unclear">{items.length}</Badge>
        </div>
        <CopyButton
          text={formatRequirementsSection(
            `Unclear Requirements (${items.length})`,
            items
          )}
          label="Copy section"
        />
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        Mentioned in the request but missing concrete detail, certainty, or sufficiently strong supporting evidence.
      </p>

      {items.length === 0 ? (
        <div className="mt-4 rounded-md border border-dashed border-border bg-background px-4 py-6 text-center text-sm text-muted-foreground">
          No unclear requirements identified.
        </div>
      ) : (
        <div className="mt-4 divide-y divide-border">
          {items.map((item) => (
            <RequirementEditorRow
              key={item.id}
              item={item}
              variant="unclear"
              onUpdate={onUpdate}
              onDelete={onDelete}
              onToggleManualAccept={onToggleManualAccept}
            />
          ))}
        </div>
      )}
    </section>
  );
}
