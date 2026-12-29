export function AppFooter() {
  return (
    <footer className="mt-auto border-t border-border bg-surface">
      <div className="mx-auto flex max-w-5xl flex-col items-start justify-between gap-2 px-4 py-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:px-6 lg:px-8">
        <p>
          <span className="font-medium text-foreground">BriefReady</span> &mdash;
          Quotations verified against source text. Review before sending.
        </p>
        <p className="shrink-0">
          Server-side Gemini analysis &middot; Heuristic priority scores
        </p>
      </div>
    </footer>
  );
}
