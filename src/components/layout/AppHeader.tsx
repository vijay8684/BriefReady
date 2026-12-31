import Image from "next/image";
import Link from "next/link";
import { History, ShieldCheck } from "lucide-react";

interface AppHeaderProps {
  onReset?: () => void;
  showNewBrief?: boolean;
  onOpenHistory?: () => void;
  historyCount?: number;
  unreadResponsesCount?: number;
}

export function AppHeader({
  onReset,
  showNewBrief = false,
  onOpenHistory,
  historyCount = 0,
  unreadResponsesCount = 0,
}: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-surface/95 backdrop-blur-xs">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            onClick={(e) => {
              if (onReset && showNewBrief) {
                e.preventDefault();
                onReset();
              }
            }}
            className="flex items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-md"
          >
            <Image
              src="/icons/briefready-mark.svg"
              alt="BriefReady logo"
              width={28}
              height={28}
              priority
              className="shrink-0"
            />
            <span className="text-base font-semibold tracking-tight text-foreground">
              BriefReady
            </span>
          </Link>
          <span className="hidden h-4 w-px bg-border sm:inline-block" aria-hidden="true" />
          <span className="hidden text-xs text-muted-foreground sm:inline-flex sm:items-center sm:gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-confirmed" aria-hidden="true" />
            Evidence-verified project briefs
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          {onOpenHistory ? (
            <button
              type="button"
              onClick={onOpenHistory}
              className="relative inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle"
            >
              <History className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              <span>History</span>
              {historyCount > 0 ? (
                <span className="text-[11px] text-muted-foreground">
                  ({historyCount})
                </span>
              ) : null}
              {unreadResponsesCount > 0 ? (
                <span
                  className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-missing px-1 text-[10px] font-semibold text-white"
                  aria-label={`${unreadResponsesCount} new client responses`}
                >
                  {unreadResponsesCount}
                </span>
              ) : null}
            </button>
          ) : null}
          {showNewBrief && onReset ? (
            <button
              type="button"
              onClick={onReset}
              className="cursor-pointer rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle"
            >
              New analysis
            </button>
          ) : (
            <span className="hidden text-xs font-medium text-muted-foreground sm:inline">
              Client Request &rarr; Structured Brief
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
