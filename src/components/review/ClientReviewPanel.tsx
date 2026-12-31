"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Link2,
  Loader2,
  ShieldOff,
} from "lucide-react";
import type {
  BriefAnalysisResult,
  ClientResponsePayload,
  OwnerShareStatus,
} from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/shared/CopyButton";
import {
  type StoredOwnerShare,
  createShareApi,
  fetchOwnerShareStatusApi,
  loadOwnerShareFromSession,
  markShareResponseReviewedApi,
  revokeShareApi,
  saveOwnerShareToSession,
} from "@/features/client-review/services/share-api";

const POLL_INTERVAL_MS = 5000;

interface ClientReviewPanelProps {
  analysis: BriefAnalysisResult;
  projectId?: string | null;
  initialShare?: {
    shareId: string;
    publicUrl: string;
    status?: OwnerShareStatus | null;
  } | null;
  onStatusChange?: (status: OwnerShareStatus | null) => void;
  onShareCreated?: (shareId: string, publicUrl: string) => void;
  createTriggerRef?: React.MutableRefObject<(() => void) | null>;
}

export function ClientReviewPanel({
  analysis,
  projectId,
  initialShare,
  onStatusChange,
  onShareCreated,
  createTriggerRef,
}: ClientReviewPanelProps) {
  const [storedShare, setStoredShare] = useState<StoredOwnerShare | null>(() => {
    const fromSession = loadOwnerShareFromSession(analysis.id);
    if (fromSession) return fromSession;
    if (initialShare?.shareId && initialShare.publicUrl) {
      return {
        shareId: initialShare.shareId,
        publicUrl: initialShare.publicUrl,
        ownerToken: "",
        createdAt: initialShare.status?.createdAt ?? new Date().toISOString(),
        expiresAt: initialShare.status?.expiresAt ?? new Date().toISOString(),
      };
    }
    return null;
  });
  const [ownerStatus, setOwnerStatus] = useState<OwnerShareStatus | null>(
    initialShare?.status ?? null
  );
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasNewResponse, setHasNewResponse] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const lastResponseCountRef = useRef<number>(0);

  const pollStatus = useCallback(
    async (share: StoredOwnerShare, signal?: AbortSignal) => {
      try {
        const res = await fetchOwnerShareStatusApi(
          share.shareId,
          share.ownerToken || null,
          signal
        );
        if (!res.ok) return;
        setOwnerStatus(res.data);
        onStatusChange?.(res.data);

        const responseEvents = res.data.events.filter(
          (e) => e.eventType === "client_response"
        );
        if (
          lastResponseCountRef.current > 0 &&
          responseEvents.length > lastResponseCountRef.current
        ) {
          setHasNewResponse(true);
        }
        lastResponseCountRef.current = responseEvents.length;
      } catch {
        // Ignore aborted or transient polling failures
      }
    },
    [onStatusChange]
  );

  // Secure 5-second active-tab polling (stops when hidden, revoked, or unmounted)
  useEffect(() => {
    if (!storedShare) return;
    if (ownerStatus?.status === "revoked" || ownerStatus?.status === "expired") {
      return;
    }

    const controller = new AbortController();
    let timerId: ReturnType<typeof setInterval> | null = null;

    const startPolling = () => {
      if (timerId) return;
      void pollStatus(storedShare, controller.signal);
      timerId = setInterval(() => {
        if (document.visibilityState === "visible") {
          void pollStatus(storedShare, controller.signal);
        }
      }, POLL_INTERVAL_MS);
    };

    const stopPolling = () => {
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        startPolling();
      } else {
        stopPolling();
      }
    };

    if (document.visibilityState === "visible") {
      startPolling();
    }
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      stopPolling();
      controller.abort();
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [storedShare, ownerStatus?.status, pollStatus]);

  const handleCreateShare = useCallback(async () => {
    setCreating(true);
    setError(null);
    try {
      const res = await createShareApi(analysis, 7, projectId);
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      const next: StoredOwnerShare = {
        shareId: res.data.shareId,
        publicUrl: res.data.publicUrl,
        ownerToken: res.data.ownerToken,
        createdAt: res.data.createdAt,
        expiresAt: res.data.expiresAt,
      };
      saveOwnerShareToSession(analysis.id, next);
      setStoredShare(next);
      onShareCreated?.(res.data.shareId, res.data.publicUrl);
    } catch {
      setError("Could not create the client review link. Please try again.");
    } finally {
      setCreating(false);
    }
  }, [analysis, projectId, onShareCreated]);

  useEffect(() => {
    if (createTriggerRef) {
      createTriggerRef.current = () => {
        void handleCreateShare();
      };
    }
  }, [createTriggerRef, handleCreateShare]);

  async function handleRevoke() {
    if (!storedShare) return;
    setRevoking(true);
    setError(null);
    try {
      const res = await revokeShareApi(
        storedShare.shareId,
        storedShare.ownerToken || null
      );
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      await pollStatus(storedShare);
    } catch {
      setError("Could not revoke the review link. Please try again.");
    } finally {
      setRevoking(false);
    }
  }

  async function handleMarkReviewed(eventId: string) {
    if (!storedShare) return;
    setError(null);
    try {
      const res = await markShareResponseReviewedApi(
        storedShare.shareId,
        storedShare.ownerToken || null,
        eventId
      );
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      setHasNewResponse(false);
      await pollStatus(storedShare);
    } catch {
      setError("Could not mark response as reviewed.");
    }
  }

  const responseEvents = (ownerStatus?.events ?? []).filter(
    (e) => e.eventType === "client_response"
  );
  const reviewedIds = new Set(ownerStatus?.reviewedResponseEventIds ?? []);
  const questionMap = new Map(
    analysis.clientQuestions.map((q) => [q.id, q.question])
  );
  const reqMap = new Map(
    [...analysis.confirmedRequirements, ...analysis.unclearRequirements].map(
      (r) => [r.id, r.title]
    )
  );

  return (
    <section
      id="section-client-review"
      aria-labelledby="client-review-heading"
      className="scroll-mt-24 rounded-lg border border-border bg-surface p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-2.5">
          <Link2 className="h-5 w-5 text-primary" aria-hidden="true" />
          <div>
            <h3
              id="client-review-heading"
              className="text-base font-semibold text-foreground"
            >
              Client Review &amp; Responses
            </h3>
            <p className="text-xs text-muted-foreground">
              Share a secure, no-login link for client clarifications. Responses append
              to an immutable history without overwriting your edits.
            </p>
          </div>
        </div>
        {!storedShare ? (
          <Button size="sm" onClick={handleCreateShare} disabled={creating}>
            {creating ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Creating link...
              </>
            ) : (
              <>
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                Create client review link
              </>
            )}
          </Button>
        ) : null}
      </div>

      {error ? (
        <p
          role="alert"
          className="mt-4 rounded-md border border-missing-border bg-missing-bg px-3.5 py-2.5 text-xs text-missing-text"
        >
          {error}
        </p>
      ) : null}

      {hasNewResponse ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-indigo-200 bg-primary-soft px-3.5 py-2.5 text-xs text-primary">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Bell className="h-3.5 w-3.5" aria-hidden="true" />
            New client response received. Review below before updating scope.
          </span>
          <button
            type="button"
            onClick={() => setHasNewResponse(false)}
            className="cursor-pointer underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {!storedShare ? (
        <div className="mt-4 rounded-md border border-dashed border-border bg-background px-4 py-6 text-center text-sm text-muted-foreground">
          No client review link created yet. Links expire after 7 days and never expose
          your private estimates or owner credentials.
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          {/* Link bar */}
          <div className="rounded-md border border-border bg-background p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant={
                    ownerStatus?.status === "revoked" ||
                    ownerStatus?.status === "expired"
                      ? "missing"
                      : "confirmed"
                  }
                >
                  {ownerStatus?.status ?? "active"}
                </Badge>
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  Expires {new Date(storedShare.expiresAt).toLocaleDateString()}
                </span>
                {ownerStatus ? (
                  <span className="text-xs text-muted-foreground">
                    &middot; {ownerStatus.answeredQuestionIds.length}/
                    {ownerStatus.totalQuestions} questions answered
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <CopyButton
                  text={storedShare.publicUrl}
                  label="Copy link"
                  copiedLabel="Link copied"
                  variant="secondary"
                  size="sm"
                />
                <a
                  href={storedShare.publicUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-medium text-foreground hover:bg-surface-subtle"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  Open
                </a>
                {ownerStatus?.status !== "revoked" ? (
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={handleRevoke}
                    disabled={revoking}
                  >
                    <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                    {revoking ? "Revoking..." : "Revoke"}
                  </Button>
                ) : null}
              </div>
            </div>
            <p className="mt-2 break-all font-mono text-xs text-slate-700">
              {storedShare.publicUrl}
            </p>
          </div>

          {/* Clarification activity timeline (collapsed by default) */}
          <div className="border-t border-border pt-3">
            <button
              type="button"
              onClick={() => setShowHistory((prev) => !prev)}
              className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-foreground hover:text-primary"
              aria-expanded={showHistory}
            >
              {showHistory ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Client response history ({responseEvents.length}{" "}
              {responseEvents.length === 1 ? "submission" : "submissions"})
            </button>
            {!showHistory && responseEvents.length === 0 ? (
              <p className="mt-1.5 text-xs text-muted-foreground">
                Waiting for client responses (checks automatically every 5 seconds while tab is open).
              </p>
            ) : null}
            {showHistory ? (
              responseEvents.length === 0 ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  No submissions yet. Checks automatically every 5 seconds while the tab is open.
                </p>
              ) : (
                <ol className="mt-3 divide-y divide-border rounded-md border border-border">
                {responseEvents.map((event, idx) => {
                  const payload = event.payload as unknown as ClientResponsePayload;
                  const isReviewed = reviewedIds.has(event.id);
                  return (
                    <li key={event.id} className="space-y-2.5 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-foreground">
                            Response #{idx + 1}
                            {payload.respondentName ? ` · ${payload.respondentName}` : ""}
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            {new Date(event.createdAt).toLocaleString()}
                          </span>
                          {isReviewed ? (
                            <Badge variant="confirmed">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              Reviewed
                            </Badge>
                          ) : (
                            <Badge variant="unclear">Pending review</Badge>
                          )}
                        </div>
                        {!isReviewed ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => handleMarkReviewed(event.id)}
                          >
                            Mark reviewed
                          </Button>
                        ) : null}
                      </div>

                      {payload.requirementFeedback?.length ? (
                        <div className="space-y-1 text-xs">
                          <p className="font-medium text-foreground">
                            Requirement feedback:
                          </p>
                          <ul className="space-y-1 pl-3 text-slate-700">
                            {payload.requirementFeedback.map((rf) => (
                              <li key={rf.requirementId}>
                                <span className="font-medium">
                                  {reqMap.get(rf.requirementId) ?? rf.requirementId}:
                                </span>{" "}
                                {rf.feedback === "correct"
                                  ? "Correct"
                                  : "Needs correction"}
                                {rf.note ? ` — "${rf.note}"` : ""}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {payload.questionAnswers?.length ? (
                        <div className="space-y-1 text-xs">
                          <p className="font-medium text-foreground">Answers:</p>
                          <ul className="space-y-1.5 pl-3 text-slate-700">
                            {payload.questionAnswers.map((qa) => (
                              <li key={qa.questionId}>
                                <span className="block font-medium text-foreground">
                                  {questionMap.get(qa.questionId) ?? qa.questionId}
                                </span>
                                <span>{qa.answer}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {payload.additionalNote ? (
                        <p className="rounded-md bg-background px-3 py-2 text-xs text-slate-700">
                          <span className="font-medium text-foreground">Client note:</span>{" "}
                          {payload.additionalNote}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
              )
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
