"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Quote,
  Send,
  ShieldOff,
} from "lucide-react";
import type {
  ApiResponse,
  InterpretationFeedback,
  PublicShareView,
} from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface PublicClientReviewProps {
  token: string;
}

export function PublicClientReview({ token }: PublicClientReviewProps) {
  const [view, setView] = useState<PublicShareView | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ code: string; message: string } | null>(
    null
  );

  const [respondentName, setRespondentName] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<Record<string, InterpretationFeedback>>({});
  const [feedbackNotes, setFeedbackNotes] = useState<Record<string, string>>({});
  const [additionalNote, setAdditionalNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  async function refreshView() {
    try {
      const res = await fetch(`/api/review/${encodeURIComponent(token)}`, {
        cache: "no-store",
      });
      const payload = (await res.json()) as ApiResponse<PublicShareView>;
      if (!res.ok || !payload.ok) {
        setLoadError({
          code: payload.ok ? "ERROR" : payload.error.code,
          message: payload.ok
            ? "Could not load this review link."
            : payload.error.message,
        });
        return;
      }
      setView(payload.data);
    } catch {
      setLoadError({
        code: "NETWORK",
        message: "Unable to reach the server. Please check your connection.",
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch(`/api/review/${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (res) => {
        const payload = (await res.json()) as ApiResponse<PublicShareView>;
        if (!active) return;
        if (!res.ok || !payload.ok) {
          setLoadError({
            code: payload.ok ? "ERROR" : payload.error.code,
            message: payload.ok
              ? "Could not load this review link."
              : payload.error.message,
          });
          return;
        }
        setView(payload.data);
      })
      .catch(() => {
        if (!active) return;
        setLoadError({
          code: "NETWORK",
          message: "Unable to reach the server. Please check your connection.",
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!view || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    setSubmitSuccess(null);

    const questionAnswers = Object.entries(answers)
      .map(([questionId, answer]) => ({ questionId, answer: answer.trim() }))
      .filter((entry) => entry.answer.length > 0);

    const requirementFeedback = Object.entries(feedback).map(
      ([requirementId, value]) => ({
        requirementId,
        feedback: value,
        note: feedbackNotes[requirementId]?.trim() || undefined,
      })
    );

    try {
      const res = await fetch(
        `/api/review/${encodeURIComponent(token)}/responses`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            questionAnswers,
            requirementFeedback,
            additionalNote: additionalNote.trim() || undefined,
            respondentName: respondentName.trim() || undefined,
          }),
        }
      );
      const payload = (await res.json()) as ApiResponse<{
        eventId: string;
        submittedAt: string;
      }>;
      if (!res.ok || !payload.ok) {
        setSubmitError(
          payload.ok
            ? "Could not submit your responses."
            : payload.error.message
        );
        return;
      }
      setSubmitSuccess(
        "Thank you — your clarification responses have been saved and sent to the project team."
      );
      setAnswers({});
      setFeedback({});
      setFeedbackNotes({});
      setAdditionalNote("");
      await refreshView();
    } catch {
      setSubmitError("Network error while submitting. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const allReqs = view
    ? [...view.snapshot.confirmedRequirements, ...view.snapshot.unclearRequirements]
    : [];

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <Image
              src="/icons/briefready-mark.svg"
              alt="BriefReady"
              width={26}
              height={26}
            />
            <span className="text-base font-semibold text-foreground">
              BriefReady
            </span>
          </div>
          <span className="text-xs text-muted-foreground">Client Clarification Review</span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
        {loading ? (
          <div className="flex items-center justify-center gap-2.5 rounded-lg border border-border bg-surface p-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
            Loading project brief for review...
          </div>
        ) : loadError ? (
          <div className="rounded-lg border border-missing-border bg-missing-bg p-6">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 text-missing" aria-hidden="true" />
              <div>
                <h1 className="text-base font-semibold text-missing-text">
                  Review link unavailable
                </h1>
                <p className="mt-1 text-sm text-slate-700">{loadError.message}</p>
              </div>
            </div>
          </div>
        ) : view?.status === "revoked" ? (
          <div className="rounded-lg border border-missing-border bg-missing-bg p-6">
            <div className="flex items-start gap-3">
              <ShieldOff className="mt-0.5 h-5 w-5 text-missing" aria-hidden="true" />
              <div>
                <h1 className="text-base font-semibold text-missing-text">
                  This review link has been revoked
                </h1>
                <p className="mt-1 text-sm text-slate-700">
                  The project owner closed this review session. Please request a new
                  link if further clarifications are needed.
                </p>
              </div>
            </div>
          </div>
        ) : view?.status === "expired" ? (
          <div className="rounded-lg border border-unclear-border bg-unclear-bg p-6">
            <div className="flex items-start gap-3">
              <Clock className="mt-0.5 h-5 w-5 text-unclear" aria-hidden="true" />
              <div>
                <h1 className="text-base font-semibold text-unclear-text">
                  This review link has expired
                </h1>
                <p className="mt-1 text-sm text-slate-700">
                  This link expired on {new Date(view.expiresAt).toLocaleDateString()}.
                  Ask your project contact to share a new link.
                </p>
              </div>
            </div>
          </div>
        ) : view ? (
          <form onSubmit={handleSubmit} className="space-y-8">
            <section className="rounded-lg border border-border bg-surface p-5 sm:p-6">
              <h1 className="text-xl font-semibold text-foreground">
                {view.snapshot.projectTitle}
              </h1>
              <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                {view.snapshot.summary}
              </p>
              <p className="mt-3 text-xs leading-5 text-slate-700">
                Please confirm whether we interpreted your requirements accurately and
                answer whichever questions you can. Partial answers are welcome — you
                can return later before{" "}
                <strong>{new Date(view.expiresAt).toLocaleDateString()}</strong> to add
                corrections.
              </p>
            </section>

            {submitSuccess ? (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-lg border border-confirmed-border bg-confirmed-bg p-4 text-sm text-confirmed-text"
              >
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{submitSuccess}</span>
              </div>
            ) : null}

            {/* Requirements feedback */}
            {allReqs.length > 0 ? (
              <section className="rounded-lg border border-border bg-surface p-5 sm:p-6">
                <h2 className="text-base font-semibold text-foreground">
                  1. Check requirement interpretations
                </h2>
                <div className="mt-4 divide-y divide-border">
                  {allReqs.map((req) => (
                    <div key={req.id} className="space-y-2.5 py-4 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-foreground">
                          {req.title}
                        </h3>
                        <Badge
                          variant={
                            req.classification === "confirmed" ? "confirmed" : "unclear"
                          }
                        >
                          {req.classification}
                        </Badge>
                      </div>
                      <p className="text-sm text-slate-700">{req.statement}</p>
                      <blockquote className="rounded-r-md border-l-2 border-border bg-background px-3 py-2 text-xs italic text-muted-foreground">
                        <Quote className="mr-1 inline h-3 w-3" aria-hidden="true" />
                        &ldquo;{req.quote}&rdquo;
                      </blockquote>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setFeedback((prev) => ({ ...prev, [req.id]: "correct" }))
                          }
                          className={`cursor-pointer rounded-md border px-3 py-1 text-xs font-medium transition-colors ${
                            feedback[req.id] === "correct"
                              ? "border-confirmed-border bg-confirmed-bg text-confirmed-text"
                              : "border-border bg-surface text-foreground hover:bg-surface-subtle"
                          }`}
                        >
                          Correct
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setFeedback((prev) => ({
                              ...prev,
                              [req.id]: "needs_correction",
                            }))
                          }
                          className={`cursor-pointer rounded-md border px-3 py-1 text-xs font-medium transition-colors ${
                            feedback[req.id] === "needs_correction"
                              ? "border-unclear-border bg-unclear-bg text-unclear-text"
                              : "border-border bg-surface text-foreground hover:bg-surface-subtle"
                          }`}
                        >
                          Needs correction
                        </button>
                      </div>
                      {feedback[req.id] === "needs_correction" ? (
                        <input
                          type="text"
                          placeholder="Optional: explain what should be adjusted..."
                          value={feedbackNotes[req.id] ?? ""}
                          onChange={(e) =>
                            setFeedbackNotes((prev) => ({
                              ...prev,
                              [req.id]: e.target.value,
                            }))
                          }
                          className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-xs"
                        />
                      ) : null}
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {/* Client questions */}
            {view.snapshot.clientQuestions.length > 0 ? (
              <section className="rounded-lg border border-border bg-surface p-5 sm:p-6">
                <h2 className="text-base font-semibold text-foreground">
                  2. Clarification questions
                </h2>
                <div className="mt-4 divide-y divide-border">
                  {view.snapshot.clientQuestions.map((q, idx) => (
                    <div key={q.id} className="space-y-2 py-4 first:pt-0 last:pb-0">
                      <label
                        htmlFor={`q-${q.id}`}
                        className="block text-sm font-medium text-foreground"
                      >
                        {idx + 1}. {q.question}
                      </label>
                      <p className="text-xs text-muted-foreground">{q.rationale}</p>
                      <textarea
                        id={`q-${q.id}`}
                        rows={2}
                        value={answers[q.id] ?? ""}
                        onChange={(e) =>
                          setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        placeholder="Type your answer (optional)..."
                        className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
                      />
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {/* Optional note + submit */}
            <section className="space-y-4 rounded-lg border border-border bg-surface p-5 sm:p-6">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Your name (optional)
                </label>
                <input
                  type="text"
                  value={respondentName}
                  onChange={(e) => setRespondentName(e.target.value)}
                  placeholder="e.g. Priya Sharma"
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Additional note (optional)
                </label>
                <textarea
                  rows={3}
                  value={additionalNote}
                  onChange={(e) => setAdditionalNote(e.target.value)}
                  placeholder="Anything else the team should know..."
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
              </div>

              {submitError ? (
                <p role="alert" className="text-xs font-medium text-missing-text">
                  {submitError}
                </p>
              ) : null}

              <Button type="submit" disabled={submitting} className="w-full sm:w-auto">
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Submitting...
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" aria-hidden="true" />
                    Submit responses
                  </>
                )}
              </Button>
            </section>

            {/* Previous responses (append-only history) */}
            {view.previousResponses.length > 0 ? (
              <section className="rounded-lg border border-border bg-surface p-5 sm:p-6">
                <h2 className="text-sm font-semibold text-foreground">
                  Previously submitted responses ({view.previousResponses.length})
                </h2>
                <ul className="mt-3 divide-y divide-border text-xs text-slate-700">
                  {view.previousResponses.map((prev, idx) => (
                    <li key={prev.eventId} className="py-3 first:pt-0 last:pb-0">
                      <p className="font-medium text-foreground">
                        Submission #{idx + 1} &middot;{" "}
                        {new Date(prev.submittedAt).toLocaleString()}
                      </p>
                      <p className="mt-0.5 text-muted-foreground">
                        {prev.response.questionAnswers.length} answer(s),{" "}
                        {prev.response.requirementFeedback.length} interpretation
                        note(s)
                        {prev.response.additionalNote ? ", plus note" : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </form>
        ) : null}
      </main>
    </div>
  );
}
