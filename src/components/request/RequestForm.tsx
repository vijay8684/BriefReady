"use client";

import { useId } from "react";
import { ArrowRight, Loader2, RotateCcw } from "lucide-react";
import { REQUEST_LIMITS } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { ExampleRequest } from "@/components/request/ExampleRequest";
import { cn } from "@/lib/utils/cn";

interface RequestFormProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  isLoading: boolean;
  validationError: string | null;
  compact?: boolean;
}

export function RequestForm({
  value,
  onChange,
  onSubmit,
  isLoading,
  validationError,
  compact = false,
}: RequestFormProps) {
  const textareaId = useId();
  const helperId = useId();
  const trimmedLength = value.trim().length;
  const charCount = value.length;
  const isOverLimit = charCount > REQUEST_LIMITS.MAX_LENGTH;
  const isUnderLimit = trimmedLength > 0 && trimmedLength < REQUEST_LIMITS.MIN_LENGTH;

  function handleFormSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isLoading) return;
    onSubmit();
  }

  return (
    <form
      onSubmit={handleFormSubmit}
      className="rounded-lg border border-border bg-surface p-4 shadow-xs sm:p-6"
      noValidate
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <label
          htmlFor={textareaId}
          className="text-sm font-semibold text-foreground"
        >
          Client project request
        </label>
        <ExampleRequest
          onSelect={(exampleText) => onChange(exampleText)}
          disabled={isLoading}
        />
      </div>

      <div className="mt-3">
        <textarea
          id={textareaId}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={isLoading}
          rows={compact ? 5 : 9}
          placeholder="Paste an email, Slack thread, meeting notes, or discovery call summary from your client..."
          aria-describedby={helperId}
          aria-invalid={Boolean(validationError) || isOverLimit}
          className={cn(
            "w-full resize-y rounded-md border bg-background px-3.5 py-3 text-sm leading-6 text-foreground placeholder:text-muted-foreground transition-colors focus:border-primary focus:bg-surface focus:outline-2 focus:outline-offset-0 focus:outline-primary/20 disabled:cursor-not-allowed disabled:opacity-60",
            validationError || isOverLimit ? "border-missing" : "border-border"
          )}
        />
      </div>

      {validationError ? (
        <p role="alert" className="mt-2 text-xs font-medium text-missing-text">
          {validationError}
        </p>
      ) : null}

      <div
        id={helperId}
        className="mt-4 flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span
            className={cn(
              "tabular-nums font-medium",
              isOverLimit
                ? "text-missing-text"
                : isUnderLimit
                  ? "text-unclear-text"
                  : "text-muted-foreground"
            )}
          >
            {charCount.toLocaleString()} / {REQUEST_LIMITS.MAX_LENGTH.toLocaleString()}{" "}
            characters
          </span>
          <span aria-hidden="true">&middot;</span>
          <span>
            {trimmedLength < REQUEST_LIMITS.MIN_LENGTH
              ? `Minimum ${REQUEST_LIMITS.MIN_LENGTH} characters`
              : trimmedLength < REQUEST_LIMITS.RECOMMENDED_MIN
                ? "Add more detail for stronger requirement extraction"
                : "Ready to analyse"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {value.length > 0 && !isLoading ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onChange("")}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Clear
            </Button>
          ) : null}
          <Button
            type="submit"
            size="default"
            disabled={isLoading || isOverLimit}
            className="w-full sm:w-auto"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Analysing...
              </>
            ) : (
              <>
                Analyse Request
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </Button>
        </div>
      </div>
    </form>
  );
}
