import type { ApiResponse, BriefAnalysisResult } from "@/types";
import type {
  ProjectRecord,
  ProjectSummaryItem,
  UpdateProjectPayload,
} from "@/features/projects/types/project";
import type { WorkflowStepId } from "@/features/execution-plan/types/plan";

export async function listProjectsApi(
  signal?: AbortSignal
): Promise<ApiResponse<ProjectSummaryItem[]>> {
  const res = await fetch("/api/projects", {
    method: "GET",
    cache: "no-store",
    signal,
  });
  return (await res.json()) as ApiResponse<ProjectSummaryItem[]>;
}

export async function createProjectApi(
  analysis: BriefAnalysisResult,
  activeStep: WorkflowStepId = "understand"
): Promise<ApiResponse<ProjectRecord>> {
  const res = await fetch("/api/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ analysis, activeStep }),
  });
  return (await res.json()) as ApiResponse<ProjectRecord>;
}

export async function getProjectApi(
  projectId: string
): Promise<ApiResponse<ProjectRecord>> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
    method: "GET",
    cache: "no-store",
  });
  return (await res.json()) as ApiResponse<ProjectRecord>;
}

export async function updateProjectApi(
  projectId: string,
  patch: UpdateProjectPayload
): Promise<ApiResponse<ProjectRecord>> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  return (await res.json()) as ApiResponse<ProjectRecord>;
}

export async function deleteProjectApi(
  projectId: string
): Promise<ApiResponse<{ deleted: true }>> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
    method: "DELETE",
  });
  return (await res.json()) as ApiResponse<{ deleted: true }>;
}
