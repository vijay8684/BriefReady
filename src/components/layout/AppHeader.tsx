import Image from "next/image";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";

interface AppHeaderProps {
  onReset?: () => void;
  showNewBrief?: boolean;
}

export function AppHeader({ onReset, showNewBrief = false }: AppHeaderProps) {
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

        <div className="flex items-center gap-3">
          {showNewBrief && onReset ? (
            <button
              type="button"
              onClick={onReset}
              className="cursor-pointer rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle"
            >
              New analysis
            </button>
          ) : (
            <span className="text-xs font-medium text-muted-foreground">
              Client Request &rarr; Structured Brief
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
