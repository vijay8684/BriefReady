"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  FileSearch,
  Loader2,
} from "lucide-react";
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
import {
  ProjectAutosaveManager,
  SessionGenerationGuard,
  type SaveStateSnapshot,
} from "@/features/projects/utils/autosave-manager";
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
  const [saveState, setSaveState] = useState<SaveStateSnapshot>({
    status: "idle",
    error: null,
    lastSavedAt: null,
    failedProjectId: null,
  });

  const generationGuardRef = useRef<SessionGenerationGuard>(new SessionGenerationGuard());
  const autosaveRef = useRef<ProjectAutosaveManager | null>(null);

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

  const refreshHistoryRef = useRef(refreshHistory);
  useEffect(() => {
    refreshHistoryRef.current = refreshHistory;
  }, [refreshHistory]);

  // Lazily construct per-project isolated autosave manager once
  useEffect(() => {
    const manager = new ProjectAutosaveManager({
      delayMs: 650,
      saveFn: async (projectId, patch) => {
        const res = await updateProjectApi(projectId, patch);
        if (!res.ok) {
          return { ok: false, message: res.error.message };
        }
        void refreshHistoryRef.current();
        return { ok: true };
      },
      onStatusChange: (snapshot) => {
        setSaveState(snapshot);
      },
    });
    autosaveRef.current = manager;
    return () => {
      manager.dispose();
      autosaveRef.current = null;
    };
  }, []);

  const handleAnalysisCreated = useCallback(
    (result: BriefAnalysisResult) => {
      // Advance generation so any older in-flight POST /api/projects cannot take over.
      const generation = generationGuardRef.current.next();
      setActiveProject(null);
      setSaveState({
        status: "saving",
        error: null,
        lastSavedAt: null,
        failedProjectId: null,
      });

      void (async () => {
        try {
          const res = await createProjectApi(result, "understand");
          if (res.ok) {
            await refreshHistory();
            // Only activate this saved project if the user has not switched/reset since.
            if (generationGuardRef.current.isCurrent(generation)) {
              setActiveProject(res.data);
              setHistoryAvailable(true);
              setHistoryError(null);
              setSaveState({
                status: "saved",
                error: null,
                lastSavedAt: res.data.updatedAt,
                failedProjectId: null,
              });
            }
          } else {
            if (
              res.error.code === "MIGRATION_REQUIRED" ||
              res.error.code === "DATABASE_NOT_CONFIGURED"
            ) {
              setHistoryAvailable(false);
              setHistoryError(res.error.message);
            }
            if (generationGuardRef.current.isCurrent(generation)) {
              setSaveState({
                status: "error",
                error: res.error.message,
                lastSavedAt: null,
                failedProjectId: null,
              });
            }
          }
        } catch {
          if (generationGuardRef.current.isCurrent(generation)) {
            setSaveState({
              status: "error",
              error: "Could not save this new analysis to Project History.",
              lastSavedAt: null,
              failedProjectId: null,
            });
          }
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

  const scheduleProjectSave = useCallback(
    (projectId: string, patch: UpdateProjectPayload) => {
      autosaveRef.current?.schedule(projectId, patch);
    },
    []
  );

  const handleRetrySave = useCallback(() => {
    void autosaveRef.current?.retryFailed(saveState.failedProjectId ?? undefined);
  }, [saveState.failedProjectId]);

  const handleOpenProject = useCallback(
    async (projectId: string) => {
      // Flush and await all pending autosaves before switching projects.
      // Abort navigation if any save failed or remains unresolved.
      if (autosaveRef.current) {
        const flushed = await autosaveRef.current.flushAll();
        if (!flushed) return;
      }
      const generation = generationGuardRef.current.next();
      setOpeningProject(true);
      setHistoryError(null);
      try {
        const res = await getProjectApi(projectId);
        if (!generationGuardRef.current.isCurrent(generation)) return;
        if (!res.ok) {
          setHistoryError(res.error.message);
          return;
        }
        setActiveProject(res.data);
        setSaveState({
          status: "saved",
          error: null,
          lastSavedAt: res.data.updatedAt,
          failedProjectId: null,
        });
        loadSavedAnalysis(res.data.originalRequest, res.data.analysis);
        // Refresh history without auto-marking client responses as reviewed.
        await refreshHistory();
      } catch {
        if (generationGuardRef.current.isCurrent(generation)) {
          setHistoryError("Could not open the saved project.");
        }
      } finally {
        if (generationGuardRef.current.isCurrent(generation)) {
          setOpeningProject(false);
        }
      }
    },
    [loadSavedAnalysis, refreshHistory]
  );

  const handleDeleteProject = useCallback(
    async (projectId: string) => {
      // Flush any other project's edits first, and discard only the deleted project's queue
      // so a debounced PATCH cannot race after DELETE.
      if (autosaveRef.current) {
        if (activeProject?.id === projectId) {
          await autosaveRef.current.flushProject(projectId);
          autosaveRef.current.discardProject(projectId);
        } else {
          autosaveRef.current.discardProject(projectId);
        }
        await autosaveRef.current.flushAll();
      }

      const res = await deleteProjectApi(projectId);
      if (!res.ok) {
        setHistoryError(res.error.message);
        return;
      }
      if (activeProject?.id === projectId) {
        generationGuardRef.current.next();
        setActiveProject(null);
        setSaveState({
          status: "idle",
          error: null,
          lastSavedAt: null,
          failedProjectId: null,
        });
        reset();
      }
      await refreshHistory();
    },
    [activeProject?.id, reset, refreshHistory]
  );

  const handleNewAnalysis = useCallback(async () => {
    // Flush and await any pending saves before clearing the workspace.
    // Abort reset if any save failed or remains unresolved.
    if (autosaveRef.current) {
      const flushed = await autosaveRef.current.flushAll();
      if (!flushed) return;
    }
    generationGuardRef.current.next();
    setActiveProject(null);
    setSaveState({
      status: "idle",
      error: null,
      lastSavedAt: null,
      failedProjectId: null,
    });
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
        onReset={() => void handleNewAnalysis()}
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
        onNewAnalysis={() => void handleNewAnalysis()}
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

          {/* Explicit save-status indicator when a project is active */}
          {analysis && historyAvailable && saveState.status !== "idle" ? (
            <div
              role={saveState.status === "error" ? "alert" : "status"}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3.5 py-2 text-xs ${
                saveState.status === "error"
                  ? "border-missing-border bg-missing-bg text-missing-text"
                  : saveState.status === "saving"
                    ? "border-border bg-surface text-muted-foreground"
                    : "border-confirmed-border bg-confirmed-bg text-confirmed-text"
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                {saveState.status === "saving" ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Saving changes...
                  </>
                ) : saveState.status === "error" ? (
                  <>
                    <CloudOff className="h-3.5 w-3.5" aria-hidden="true" />
                    {saveState.error ?? "Changes could not be saved."}
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    All changes saved to Project History
                  </>
                )}
              </span>
              {saveState.status === "error" && saveState.failedProjectId ? (
                <button
                  type="button"
                  onClick={handleRetrySave}
                  className="cursor-pointer font-semibold underline"
                >
                  Retry save
                </button>
              ) : null}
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
