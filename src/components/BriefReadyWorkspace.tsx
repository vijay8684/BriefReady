"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, FileSearch, AlertTriangle, Loader2 } from "lucide-react";
import { AppHeader } from "@/components/layout/AppHeader";
import { AppFooter } from "@/components/layout/AppFooter";
import { RequestForm } from "@/components/request/RequestForm";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorMessage } from "@/components/shared/ErrorMessage";
import { AnalysisResults } from "@/components/results/AnalysisResults";
import { ProjectHistoryPanel } from "@/components/history/ProjectHistoryPanel";
import { useBriefAnalysis } from "@/features/brief-analysis/hooks/useBriefAnalysis";
import {
  createProjectApi,
  deleteProjectApi,
  getProjectApi,
  listProjectsApi,
  updateProjectApi,
} from "@/features/projects/services/projects-api";
import type {
  ProjectRecord,
  ProjectSummaryItem,
  UpdateProjectPayload,
} from "@/features/projects/types/project";
import type { BriefAnalysisResult } from "@/types";

const HISTORY_POLL_MS = 8000;

const WORKFLOW_NOTES = [
  {
    icon: CheckCircle2,
    iconClass: "text-confirmed",
    title: "Evidence-backed scope",
    description:
      "Every confirmed and unclear item keeps its verbatim client quotation, checked for exact match and semantic support.",
  },
  {
    icon: AlertTriangle,
    iconClass: "text-unclear",
    title: "Flags gaps & contradictions",
    description:
      "Ambiguous statements stay unclear, absent decisions are never invented, and conflicting claims are shown side by side.",
  },
  {
    icon: FileSearch,
    iconClass: "text-primary",
    title: "Edit, copy & export PDF",
    description:
      "Refine requirements directly, check off deliverables, copy plain text, and export the complete Project Build Guide as a PDF.",
  },
] as const;

export function BriefReadyWorkspace() {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [projects, setProjects] = useState<ProjectSummaryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyAvailable, setHistoryAvailable] = useState(true);
  const [activeProject, setActiveProject] = useState<ProjectRecord | null>(null);
  const [openingProject, setOpeningProject] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingPatchRef = useRef<UpdateProjectPayload | null>(null);

  const refreshHistory = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await listProjectsApi(signal);
      if (!res.ok) {
        if (
          res.error.code === "MIGRATION_REQUIRED" ||
          res.error.code === "DATABASE_NOT_CONFIGURED"
        ) {
          setHistoryAvailable(false);
          setHistoryError(res.error.message);
        }
        return;
      }
      setHistoryAvailable(true);
      setHistoryError(null);
      setProjects(res.data);
    } catch {
      // Ignore transient/aborted polling failures
    }
  }, []);

  const handleAnalysisCreated = useCallback(
    (result: BriefAnalysisResult) => {
      // Create a separate persistent project entry for every new analysis
      setActiveProject(null);
      void (async () => {
        try {
          const res = await createProjectApi(result, "understand");
          if (res.ok) {
            setActiveProject(res.data);
            setHistoryAvailable(true);
            setHistoryError(null);
            await refreshHistory();
          } else if (
            res.error.code === "MIGRATION_REQUIRED" ||
            res.error.code === "DATABASE_NOT_CONFIGURED"
          ) {
            setHistoryAvailable(false);
            setHistoryError(res.error.message);
          }
        } catch {
          // Keep local analysis usable even if history save fails transiently
        }
      })();
    },
    [refreshHistory]
  );

  const {
    requestText,
    setRequestText,
    isLoading,
    analysis,
    error,
    validationError,
    submit,
    updateAnalysis,
    loadSavedAnalysis,
    dismissError,
    reset,
  } = useBriefAnalysis({ onAnalysisCreated: handleAnalysisCreated });

  // Initial load + active-tab polling for unread client responses across all projects
  useEffect(() => {
    const controller = new AbortController();
    let timerId: ReturnType<typeof setInterval> | null = null;

    const load = () => {
      if (document.visibilityState !== "visible") return;
      void refreshHistory(controller.signal);
    };

    load();
    timerId = setInterval(() => {
      if (document.visibilityState === "visible" && historyAvailable) {
        void refreshHistory(controller.signal);
      }
    }, HISTORY_POLL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void refreshHistory(controller.signal);
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      if (timerId) clearInterval(timerId);
      controller.abort();
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [refreshHistory, historyAvailable]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const scheduleProjectSave = useCallback(
    (projectId: string, patch: UpdateProjectPayload) => {
      pendingPatchRef.current = {
        ...(pendingPatchRef.current ?? {}),
        ...patch,
      };
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        const merged = pendingPatchRef.current;
        pendingPatchRef.current = null;
        if (!merged) return;
        void updateProjectApi(projectId, merged).then((res) => {
          if (res.ok) {
            void refreshHistory();
          }
        });
      }, 650);
    },
    [refreshHistory]
  );

  const handleOpenProject = useCallback(
    async (projectId: string) => {
      setOpeningProject(true);
      setHistoryError(null);
      try {
        const res = await getProjectApi(projectId);
        if (!res.ok) {
          setHistoryError(res.error.message);
          return;
        }
        setActiveProject(res.data);
        loadSavedAnalysis(res.data.originalRequest, res.data.analysis);
        // Refresh history without auto-marking responses as reviewed
        await refreshHistory();
      } catch {
        setHistoryError("Could not open the saved project.");
      } finally {
        setOpeningProject(false);
      }
    },
    [loadSavedAnalysis, refreshHistory]
  );

  const handleDeleteProject = useCallback(
    async (projectId: string) => {
      const res = await deleteProjectApi(projectId);
      if (!res.ok) {
        setHistoryError(res.error.message);
        return;
      }
      if (activeProject?.id === projectId) {
        setActiveProject(null);
        reset();
      }
      await refreshHistory();
    },
    [activeProject?.id, reset, refreshHistory]
  );

  const handleNewAnalysis = useCallback(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    pendingPatchRef.current = null;
    setActiveProject(null);
    reset();
  }, [reset]);

  const handleOpenHistory = useCallback(() => {
    setHistoryOpen(true);
    setHistoryLoading(true);
    void refreshHistory().finally(() => setHistoryLoading(false));
  }, [refreshHistory]);

  const unreadResponsesCount = projects.reduce(
    (sum, p) => sum + (p.hasNewClientResponse ? 1 : 0),
    0
  );
  const hasResults = Boolean(analysis);

  return (
    <>
      <AppHeader
        onReset={handleNewAnalysis}
        showNewBrief={hasResults || isLoading}
        onOpenHistory={handleOpenHistory}
        historyCount={projects.length}
        unreadResponsesCount={unreadResponsesCount}
      />

      <ProjectHistoryPanel
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        projects={projects}
        activeProjectId={activeProject?.id ?? null}
        loading={historyLoading}
        error={historyError}
        onSelectProject={(id) => void handleOpenProject(id)}
        onNewAnalysis={handleNewAnalysis}
        onDeleteProject={(id) => void handleDeleteProject(id)}
      />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <div className="space-y-8">
          {/* Focused product heading */}
          <section className="max-w-2xl">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Turn messy client requests into verified project briefs
            </h1>
            <p className="mt-2.5 text-sm leading-6 text-muted-foreground sm:text-base">
              Paste raw client messages to separate confirmed scope from unclear
              requests and missing decisions &mdash; backed by source quotations
              and ready-to-send client questions.
            </p>
          </section>

          {/* Subtle configuration notice only when history migration hasn't run yet */}
          {!historyAvailable && historyError ? (
            <div
              role="status"
              className="rounded-md border border-unclear-border bg-unclear-bg px-4 py-2.5 text-xs text-unclear-text"
            >
              <strong>Project History setup needed:</strong> {historyError}
            </div>
          ) : null}

          {/* Request input form */}
          <RequestForm
            value={requestText}
            onChange={setRequestText}
            onSubmit={submit}
            isLoading={isLoading}
            validationError={validationError}
            compact={hasResults}
          />

          {/* API error feedback */}
          {error ? (
            <ErrorMessage
              message={error.message}
              details={error.details}
              onRetry={submit}
              onDismiss={dismissError}
            />
          ) : null}

          {/* Active loading feedback */}
          {isLoading || openingProject ? (
            openingProject ? (
              <div className="flex items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 py-10 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
                Loading saved project...
              </div>
            ) : (
              <LoadingState />
            )
          ) : null}

          {/* Editable analysis results */}
          {!isLoading && !openingProject && analysis ? (
            <AnalysisResults
              key={activeProject?.id ?? analysis.id}
              analysis={analysis}
              projectId={activeProject?.id ?? null}
              initialProjectState={
                activeProject
                  ? {
                      scopeApprovals: activeProject.scopeApprovals,
                      executionPlan: activeProject.executionPlan,
                      estimate: activeProject.estimate,
                      activeStep: activeProject.activeStep,
                      hasExported: activeProject.hasExported,
                      shareId: activeProject.shareId,
                      sharePublicUrl: activeProject.sharePublicUrl,
                      shareStatus: activeProject.shareStatus,
                    }
                  : undefined
              }
              onProjectStateChange={(patch) => {
                if (activeProject?.id) {
                  scheduleProjectSave(activeProject.id, patch);
                }
              }}
              onChange={(updated) => {
                updateAnalysis(updated);
                if (activeProject?.id) {
                  scheduleProjectSave(activeProject.id, { analysis: updated });
                }
              }}
            />
          ) : null}

          {/* Calm initial empty state explaining the workflow */}
          {!isLoading && !openingProject && !analysis && !error ? (
            <section
              aria-label="How BriefReady works"
              className="grid gap-4 border-t border-border pt-8 sm:grid-cols-3"
            >
              {WORKFLOW_NOTES.map(({ icon: Icon, iconClass, title, description }) => (
                <div key={title} className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Icon className={`h-4 w-4 shrink-0 ${iconClass}`} aria-hidden="true" />
                    <h2 className="text-sm font-semibold text-foreground">{title}</h2>
                  </div>
                  <p className="text-xs leading-5 text-muted-foreground">
                    {description}
                  </p>
                </div>
              ))}
            </section>
          ) : null}
        </div>
      </main>

      <AppFooter />
    </>
  );
}
