"use client";

import { useMemo, useState } from "react";
import {
  Bell,
  Clock,
  FolderOpen,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { ProjectSummaryItem } from "@/features/projects/types/project";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface ProjectHistoryPanelProps {
  open: boolean;
  onClose: () => void;
  projects: ProjectSummaryItem[];
  activeProjectId: string | null;
  loading: boolean;
  error: string | null;
  onSelectProject: (projectId: string) => void;
  onNewAnalysis: () => void;
  onDeleteProject: (projectId: string) => void;
}

const STEP_LABEL: Record<ProjectSummaryItem["activeStep"], string> = {
  understand: "Reviewing request",
  clarify: "Clarifying with client",
  scope: "Deciding scope",
  plan: "Build plan",
  estimate: "Estimating",
  export: "Build guide",
};

export function ProjectHistoryPanel({
  open,
  onClose,
  projects,
  activeProjectId,
  loading,
  error,
  onSelectProject,
  onNewAnalysis,
  onDeleteProject,
}: ProjectHistoryPanelProps) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.projectTitle.toLowerCase().includes(q) ||
        p.summary.toLowerCase().includes(q)
    );
  }, [projects, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-slate-900/25"
      role="dialog"
      aria-modal="true"
      aria-label="Project History"
    >
      <button
        type="button"
        aria-label="Close project history"
        onClick={onClose}
        className="flex-1 cursor-pointer"
      />
      <aside className="flex h-full w-full max-w-sm flex-col border-l border-border bg-surface shadow-lg">
        <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
          <div className="flex items-center gap-2">
            <FolderOpen className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-foreground">
              Project History
            </h2>
            <Badge variant="outline">{projects.length}</Badge>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close history panel"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="space-y-2.5 border-b border-border p-3.5">
          <Button
            size="sm"
            className="w-full"
            onClick={() => {
              onNewAnalysis();
              onClose();
            }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            New analysis
          </Button>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search previous projects..."
              aria-label="Search previous projects"
              className="w-full rounded-md border border-border bg-background py-1.5 pl-8 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5">
          {error ? (
            <div
              role="alert"
              className="m-1 rounded-md border border-unclear-border bg-unclear-bg px-3 py-2.5 text-xs leading-5 text-unclear-text"
            >
              {error}
            </div>
          ) : null}

          {loading && projects.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-muted-foreground">
              Loading saved analyses...
            </p>
          ) : filtered.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs leading-5 text-muted-foreground">
              {projects.length === 0
                ? "No saved analyses yet. Submit a client request to start your first project."
                : "No projects match your search."}
            </p>
          ) : (
            <ul className="space-y-1.5">
              {filtered.map((project) => {
                const isActive = project.id === activeProjectId;
                return (
                  <li
                    key={project.id}
                    className={`rounded-md border p-3 transition-colors ${
                      isActive
                        ? "border-primary bg-primary-soft/50"
                        : "border-border bg-surface hover:bg-background"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectProject(project.id);
                          onClose();
                        }}
                        className="min-w-0 flex-1 cursor-pointer text-left"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-medium text-foreground">
                            {project.projectTitle}
                          </span>
                          {project.hasNewClientResponse ? (
                            <Badge variant="missing">
                              <Bell className="h-2.5 w-2.5" aria-hidden="true" />
                              New client response
                            </Badge>
                          ) : null}
                        </div>
                        {project.summary ? (
                          <p className="mt-1 line-clamp-2 text-xs leading-4 text-muted-foreground">
                            {project.summary}
                          </p>
                        ) : null}
                        <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {new Date(project.updatedAt).toLocaleDateString()}
                          </span>
                          <span>{STEP_LABEL[project.activeStep]}</span>
                          {project.shareStatus === "active" &&
                          project.unansweredQuestions > 0 ? (
                            <span>
                              {project.unansweredQuestions} unanswered
                            </span>
                          ) : null}
                          {project.hasExported ? (
                            <span className="text-confirmed">Exported</span>
                          ) : null}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteProject(project.id)}
                        aria-label={`Delete ${project.projectTitle}`}
                        title="Delete project"
                        className="cursor-pointer rounded p-1 text-muted-foreground hover:bg-missing-bg hover:text-missing-text"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
