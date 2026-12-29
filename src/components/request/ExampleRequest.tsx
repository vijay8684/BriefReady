"use client";

import { FileText } from "lucide-react";
import { EXAMPLE_REQUESTS } from "@/lib/constants";
import { Button } from "@/components/ui/button";

interface ExampleRequestProps {
  onSelect: (text: string) => void;
  disabled?: boolean;
}

export function ExampleRequest({ onSelect, disabled = false }: ExampleRequestProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
        Try an example:
      </span>
      {EXAMPLE_REQUESTS.map((example) => (
        <Button
          key={example.id}
          variant="secondary"
          size="sm"
          disabled={disabled}
          onClick={() => onSelect(example.text)}
          title={example.summary}
        >
          {example.label}
        </Button>
      ))}
    </div>
  );
}
