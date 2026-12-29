import { AlertCircle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ErrorMessageProps {
  title?: string;
  message: string;
  details?: string[];
  onRetry?: () => void;
  onDismiss?: () => void;
}

export function ErrorMessage({
  title = "Unable to complete analysis",
  message,
  details,
  onRetry,
  onDismiss,
}: ErrorMessageProps) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-missing-border bg-missing-bg p-4 sm:p-5"
    >
      <div className="flex items-start gap-3">
        <AlertCircle
          className="mt-0.5 h-5 w-5 shrink-0 text-missing"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-missing-text">{title}</h3>
          <p className="mt-1 text-sm text-slate-700">{message}</p>
          {details && details.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-700">
              {details.map((detail, idx) => (
                <li key={`${detail}-${idx}`}>{detail}</li>
              ))}
            </ul>
          ) : null}
          {onRetry || onDismiss ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {onRetry ? (
                <Button variant="secondary" size="sm" onClick={onRetry}>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Try again
                </Button>
              ) : null}
              {onDismiss ? (
                <Button variant="ghost" size="sm" onClick={onDismiss}>
                  Dismiss
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
