import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BriefAnalysisResult } from "@/features/brief-analysis/types/analysis";
import type { ProjectEstimate } from "@/features/estimation/types/estimate";
import type {
  OwnerShareStatus,
  ShareEventType,
} from "@/features/client-review/types/share";
import type {
  ProjectExecutionPlan,
  ScopeApprovalRecord,
  WorkflowStepId,
} from "@/features/execution-plan/types/plan";
import type {
  ProjectRecord,
  ProjectSummaryItem,
  UpdateProjectPayload,
} from "@/features/projects/types/project";
import { getSupabaseAdminClient } from "@/server/db/supabase-admin";

export class ProjectServiceError extends Error {
  constructor(
    public readonly code:
      | "NOT_FOUND"
      | "INVALID_INPUT"
      | "MIGRATION_REQUIRED"
      | "DATABASE_ERROR",
    public readonly status: 400 | 404 | 500 | 503,
    message: string
  ) {
    super(message);
    this.name = "ProjectServiceError";
  }
}

interface ProjectRow {
  id: string;
  workspace_id: string;
  project_title: string;
  summary: string;
  original_request: string;
  analysis: BriefAnalysisResult;
  scope_approvals: Record<string, ScopeApprovalRecord> | null;
  execution_plan: ProjectExecutionPlan | null;
  estimate: ProjectEstimate | null;
  share_id: string | null;
  share_public_url: string | null;
  active_step: WorkflowStepId;
  has_exported: boolean;
  created_at: string;
  updated_at: string;
}

interface ShareMetaRow {
  id: string;
  project_title: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  brief_snapshot: { clientQuestions?: Array<{ id: string }> };
}

interface ShareEventRow {
  id: string;
  share_id: string;
  event_type: ShareEventType;
  payload: Record<string, unknown>;
  created_at: string;
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /brief_projects|brief_workspaces|schema cache|does not exist/i.test(
      error.message ?? ""
    )
  );
}

function computeShareLifecycle(
  row: Pick<ShareMetaRow, "expires_at" | "revoked_at">
): "active" | "expired" | "revoked" {
  if (row.revoked_at) return "revoked";
  if (new Date(row.expires_at).getTime() <= Date.now()) return "expired";
  return "active";
}

function computeShareMetrics(
  share: ShareMetaRow | undefined,
  events: ShareEventRow[]
): {
  shareStatus: "none" | "active" | "expired" | "revoked";
  totalQuestions: number;
  answeredQuestionIds: string[];
  reviewedResponseEventIds: string[];
  totalResponses: number;
  unreadResponseCount: number;
} {
  if (!share) {
    return {
      shareStatus: "none",
      totalQuestions: 0,
      answeredQuestionIds: [],
      reviewedResponseEventIds: [],
      totalResponses: 0,
      unreadResponseCount: 0,
    };
  }

  const answeredSet = new Set<string>();
  const reviewedSet = new Set<string>();
  const responseEventIds: string[] = [];

  for (const ev of events) {
    if (ev.event_type === "client_response") {
      responseEventIds.push(ev.id);
      const answers = (
        ev.payload as { questionAnswers?: Array<{ questionId?: string }> }
      ).questionAnswers;
      if (Array.isArray(answers)) {
        for (const a of answers) {
          if (typeof a?.questionId === "string") answeredSet.add(a.questionId);
        }
      }
    } else if (ev.event_type === "response_reviewed") {
      const targetId = (ev.payload as { responseEventId?: unknown }).responseEventId;
      if (typeof targetId === "string") reviewedSet.add(targetId);
    }
  }

  const unreadResponseCount = responseEventIds.filter(
    (id) => !reviewedSet.has(id)
  ).length;

  return {
    shareStatus: computeShareLifecycle(share),
    totalQuestions: share.brief_snapshot?.clientQuestions?.length ?? 0,
    answeredQuestionIds: Array.from(answeredSet),
    reviewedResponseEventIds: Array.from(reviewedSet),
    totalResponses: responseEventIds.length,
    unreadResponseCount,
  };
}

/**
 * Lists all saved projects belonging strictly to the caller's workspace,
 * enriched with live unread client-response indicators from brief_share_events.
 */
export async function listWorkspaceProjects(
  workspaceId: string,
  client?: SupabaseClient
): Promise<ProjectSummaryItem[]> {
  const db = client ?? getSupabaseAdminClient();
  const { data: rows, error } = await db
    .from("brief_projects")
    .select(
      "id, project_title, summary, analysis, share_id, active_step, has_exported, created_at, updated_at"
    )
    .eq("workspace_id", workspaceId)
    .order("updated_at", { ascending: false });

  if (error) {
    if (isMissingTableError(error)) {
      throw new ProjectServiceError(
        "MIGRATION_REQUIRED",
        503,
        "Project History tables are not created yet. Run supabase/migrations/20261231010000_create_brief_projects.sql in your Supabase SQL Editor."
      );
    }
    throw new ProjectServiceError(
      "DATABASE_ERROR",
      500,
      "Unable to load project history."
    );
  }

  const projectRows = (rows ?? []) as Array<
    Pick<
      ProjectRow,
      | "id"
      | "project_title"
      | "summary"
      | "analysis"
      | "share_id"
      | "active_step"
      | "has_exported"
      | "created_at"
      | "updated_at"
    >
  >;

  const shareIds = Array.from(
    new Set(projectRows.map((p) => p.share_id).filter((id): id is string => Boolean(id)))
  );

  const shareMap = new Map<string, ShareMetaRow>();
  const eventsByShare = new Map<string, ShareEventRow[]>();

  if (shareIds.length > 0) {
    const { data: shares } = await db
      .from("brief_shares")
      .select("id, project_title, created_at, expires_at, revoked_at, brief_snapshot")
      .in("id", shareIds);

    for (const s of (shares ?? []) as ShareMetaRow[]) {
      shareMap.set(s.id, s);
    }

    const { data: events } = await db
      .from("brief_share_events")
      .select("id, share_id, event_type, payload, created_at")
      .in("share_id", shareIds)
      .order("created_at", { ascending: true });

    for (const ev of (events ?? []) as ShareEventRow[]) {
      const list = eventsByShare.get(ev.share_id) ?? [];
      list.push(ev);
      eventsByShare.set(ev.share_id, list);
    }
  }

  return projectRows.map((p) => {
    const share = p.share_id ? shareMap.get(p.share_id) : undefined;
    const events = p.share_id ? (eventsByShare.get(p.share_id) ?? []) : [];
    const metrics = computeShareMetrics(share, events);
    const totalQuestions =
      share !== undefined
        ? metrics.totalQuestions
        : p.analysis?.clientQuestions?.length ?? 0;
    const unansweredQuestions = Math.max(
      0,
      totalQuestions - metrics.answeredQuestionIds.length
    );

    return {
      id: p.id,
      projectTitle: p.project_title,
      summary: p.summary,
      createdAt: p.created_at,
      updatedAt: p.updated_at,
      activeStep: p.active_step,
      hasExported: p.has_exported,
      shareId: p.share_id,
      shareStatus: metrics.shareStatus,
      totalQuestions,
      unansweredQuestions,
      totalResponses: metrics.totalResponses,
      unreadResponseCount: metrics.unreadResponseCount,
      hasNewClientResponse: metrics.unreadResponseCount > 0,
    };
  });
}

export async function createProjectRecord(input: {
  workspaceId: string;
  analysis: BriefAnalysisResult;
  activeStep?: WorkflowStepId;
  client?: SupabaseClient;
}): Promise<ProjectRecord> {
  const db = input.client ?? getSupabaseAdminClient();
  const now = new Date().toISOString();

  const { data, error } = await db
    .from("brief_projects")
    .insert({
      workspace_id: input.workspaceId,
      project_title: input.analysis.projectTitle,
      summary: input.analysis.summary,
      original_request: input.analysis.originalRequest,
      analysis: input.analysis,
      scope_approvals: {},
      execution_plan: null,
      estimate: null,
      share_id: null,
      share_public_url: null,
      active_step: input.activeStep ?? "understand",
      has_exported: false,
      created_at: now,
      updated_at: now,
    })
    .select("*")
    .single<ProjectRow>();

  if (error || !data) {
    if (isMissingTableError(error)) {
      throw new ProjectServiceError(
        "MIGRATION_REQUIRED",
        503,
        "Project History tables are not created yet. Run supabase/migrations/20261231010000_create_brief_projects.sql in your Supabase SQL Editor."
      );
    }
    throw new ProjectServiceError(
      "DATABASE_ERROR",
      500,
      "Unable to save the new project analysis."
    );
  }

  return mapProjectRow(data, null);
}

function mapProjectRow(
  row: ProjectRow,
  shareStatus: OwnerShareStatus | null
): ProjectRecord {
  return {
    id: row.id,
    projectTitle: row.project_title,
    summary: row.summary,
    originalRequest: row.original_request,
    analysis: row.analysis,
    scopeApprovals: row.scope_approvals ?? {},
    executionPlan: row.execution_plan ?? null,
    estimate: row.estimate ?? null,
    shareId: row.share_id,
    sharePublicUrl: row.share_public_url,
    shareStatus,
    activeStep: row.active_step,
    hasExported: row.has_exported,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Loads a single saved project strictly scoped to workspaceId, including its
 * linked share status & immutable response events.
 * IMPORTANT: Never marks client responses as reviewed automatically!
 */
export async function getProjectRecord(input: {
  workspaceId: string;
  projectId: string;
  client?: SupabaseClient;
}): Promise<ProjectRecord> {
  const db = input.client ?? getSupabaseAdminClient();
  const { data: row, error } = await db
    .from("brief_projects")
    .select("*")
    .eq("id", input.projectId)
    .eq("workspace_id", input.workspaceId)
    .maybeSingle<ProjectRow>();

  if (error) {
    if (isMissingTableError(error)) {
      throw new ProjectServiceError(
        "MIGRATION_REQUIRED",
        503,
        "Project History tables are not created yet. Run supabase/migrations/20261231010000_create_brief_projects.sql in your Supabase SQL Editor."
      );
    }
    throw new ProjectServiceError(
      "DATABASE_ERROR",
      500,
      "Unable to load the saved project."
    );
  }

  if (!row) {
    throw new ProjectServiceError(
      "NOT_FOUND",
      404,
      "Project not found in your workspace."
    );
  }

  let shareStatus: OwnerShareStatus | null = null;
  if (row.share_id) {
    const { data: share } = await db
      .from("brief_shares")
      .select("id, project_title, created_at, expires_at, revoked_at, brief_snapshot")
      .eq("id", row.share_id)
      .maybeSingle<ShareMetaRow>();

    if (share) {
      const { data: eventsData } = await db
        .from("brief_share_events")
        .select("id, share_id, event_type, payload, created_at")
        .eq("share_id", share.id)
        .order("created_at", { ascending: true });

      const events = (eventsData ?? []) as ShareEventRow[];
      const metrics = computeShareMetrics(share, events);
      shareStatus = {
        shareId: share.id,
        projectTitle: share.project_title,
        createdAt: share.created_at,
        expiresAt: share.expires_at,
        revokedAt: share.revoked_at,
        status: computeShareLifecycle(share),
        totalQuestions: metrics.totalQuestions,
        answeredQuestionIds: metrics.answeredQuestionIds,
        reviewedResponseEventIds: metrics.reviewedResponseEventIds,
        events: events.map((ev) => ({
          id: ev.id,
          shareId: ev.share_id,
          eventType: ev.event_type,
          payload: ev.payload ?? {},
          createdAt: ev.created_at,
        })),
      };
    }
  }

  return mapProjectRow(row, shareStatus);
}

export async function updateProjectRecord(input: {
  workspaceId: string;
  projectId: string;
  patch: UpdateProjectPayload;
  client?: SupabaseClient;
}): Promise<ProjectRecord> {
  const db = input.client ?? getSupabaseAdminClient();
  const updateData: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (input.patch.analysis !== undefined) {
    updateData.analysis = input.patch.analysis;
    updateData.project_title = input.patch.analysis.projectTitle;
    updateData.summary = input.patch.analysis.summary;
  }
  if (input.patch.projectTitle !== undefined) {
    updateData.project_title = input.patch.projectTitle;
  }
  if (input.patch.summary !== undefined) {
    updateData.summary = input.patch.summary;
  }
  if (input.patch.scopeApprovals !== undefined) {
    updateData.scope_approvals = input.patch.scopeApprovals;
  }
  if (input.patch.executionPlan !== undefined) {
    updateData.execution_plan = input.patch.executionPlan;
  }
  if (input.patch.estimate !== undefined) {
    updateData.estimate = input.patch.estimate;
  }
  if (input.patch.shareId !== undefined) {
    updateData.share_id = input.patch.shareId;
  }
  if (input.patch.sharePublicUrl !== undefined) {
    updateData.share_public_url = input.patch.sharePublicUrl;
  }
  if (input.patch.activeStep !== undefined) {
    updateData.active_step = input.patch.activeStep;
  }
  if (input.patch.hasExported !== undefined) {
    updateData.has_exported = input.patch.hasExported;
  }

  const { data, error } = await db
    .from("brief_projects")
    .update(updateData)
    .eq("id", input.projectId)
    .eq("workspace_id", input.workspaceId)
    .select("*")
    .maybeSingle<ProjectRow>();

  if (error) {
    throw new ProjectServiceError(
      "DATABASE_ERROR",
      500,
      "Could not save changes to this project."
    );
  }
  if (!data) {
    throw new ProjectServiceError(
      "NOT_FOUND",
      404,
      "Project not found in your workspace."
    );
  }

  return getProjectRecord({
    workspaceId: input.workspaceId,
    projectId: data.id,
    client: db,
  });
}

export async function deleteProjectRecord(input: {
  workspaceId: string;
  projectId: string;
  client?: SupabaseClient;
}): Promise<void> {
  const db = input.client ?? getSupabaseAdminClient();
  const { error } = await db
    .from("brief_projects")
    .delete()
    .eq("id", input.projectId)
    .eq("workspace_id", input.workspaceId);

  if (error) {
    throw new ProjectServiceError(
      "DATABASE_ERROR",
      500,
      "Could not delete this project."
    );
  }
}
