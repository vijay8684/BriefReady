import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ClientResponsePayload,
  CreatedShareResponse,
  OwnerShareStatus,
  PublicBriefSnapshot,
  PublicShareView,
  ShareEventRecord,
  ShareEventType,
} from "@/features/client-review/types/share";
import { buildPublicBriefSnapshot } from "@/features/client-review/types/share";
import type { BriefAnalysisResult } from "@/features/brief-analysis/types/analysis";
import { getSupabaseAdminClient } from "@/server/db/supabase-admin";
import {
  generateSecureToken,
  hashToken,
  safeCompareHashes,
} from "@/server/security/tokens";

export class ShareServiceError extends Error {
  constructor(
    public readonly code:
      | "NOT_FOUND"
      | "UNAUTHORIZED"
      | "LINK_EXPIRED"
      | "LINK_REVOKED"
      | "INVALID_INPUT"
      | "DATABASE_ERROR",
    public readonly status: 400 | 401 | 404 | 410 | 500,
    message: string
  ) {
    super(message);
    this.name = "ShareServiceError";
  }
}

interface ShareRow {
  id: string;
  public_token_hash: string;
  owner_token_hash: string;
  project_title: string;
  brief_snapshot: PublicBriefSnapshot;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  workspace_id?: string | null;
  project_id?: string | null;
}

interface ShareEventRow {
  id: string;
  share_id: string;
  event_type: ShareEventType;
  payload: Record<string, unknown>;
  created_at: string;
}

function computeShareStatus(row: Pick<ShareRow, "expires_at" | "revoked_at">): "active" | "expired" | "revoked" {
  if (row.revoked_at) return "revoked";
  if (new Date(row.expires_at).getTime() <= Date.now()) return "expired";
  return "active";
}

function mapEventRow(row: ShareEventRow): ShareEventRecord {
  return {
    id: row.id,
    shareId: row.share_id,
    eventType: row.event_type,
    payload: row.payload ?? {},
    createdAt: row.created_at,
  };
}

/**
 * Validates that every questionId and requirementId in a client submission
 * belongs strictly to this share's snapshot (prevents cross-share/forged IDs).
 */
export function validateClientSubmissionReferences(
  snapshot: PublicBriefSnapshot,
  payload: ClientResponsePayload
): { valid: boolean; message?: string } {
  const validQuestionIds = new Set(snapshot.clientQuestions.map((q) => q.id));
  const validRequirementIds = new Set([
    ...snapshot.confirmedRequirements.map((r) => r.id),
    ...snapshot.unclearRequirements.map((r) => r.id),
  ]);

  const seenQuestions = new Set<string>();
  for (const qa of payload.questionAnswers) {
    if (!validQuestionIds.has(qa.questionId)) {
      return {
        valid: false,
        message: `Unknown question reference "${qa.questionId}" for this review link.`,
      };
    }
    if (seenQuestions.has(qa.questionId)) {
      return {
        valid: false,
        message: `Duplicate answer submitted for question "${qa.questionId}".`,
      };
    }
    seenQuestions.add(qa.questionId);
  }

  const seenReqs = new Set<string>();
  for (const rf of payload.requirementFeedback) {
    if (!validRequirementIds.has(rf.requirementId)) {
      return {
        valid: false,
        message: `Unknown requirement reference "${rf.requirementId}" for this review link.`,
      };
    }
    if (seenReqs.has(rf.requirementId)) {
      return {
        valid: false,
        message: `Duplicate feedback submitted for requirement "${rf.requirementId}".`,
      };
    }
    seenReqs.add(rf.requirementId);
  }

  return { valid: true };
}

export async function createShareSession(input: {
  analysis: BriefAnalysisResult;
  expiresInDays?: number;
  baseOrigin: string;
  workspaceId?: string | null;
  projectId?: string | null;
  client?: SupabaseClient;
}): Promise<CreatedShareResponse> {
  const db = input.client ?? getSupabaseAdminClient();
  const expiresInDays = Math.min(30, Math.max(1, input.expiresInDays ?? 7));

  const publicToken = generateSecureToken();
  const ownerToken = generateSecureToken();
  const publicTokenHash = hashToken(publicToken);
  const ownerTokenHash = hashToken(ownerToken);

  const createdAt = new Date();
  const expiresAt = new Date(
    createdAt.getTime() + expiresInDays * 24 * 60 * 60 * 1000
  );

  // Strip private/internal freelancer fields (no estimates, no raw unshared notes)
  const snapshot = buildPublicBriefSnapshot({
    projectTitle: input.analysis.projectTitle,
    summary: input.analysis.summary,
    confirmedRequirements: input.analysis.confirmedRequirements,
    unclearRequirements: input.analysis.unclearRequirements,
    missingDecisions: input.analysis.missingDecisions,
    clientQuestions: input.analysis.clientQuestions,
  });

  const insertPayload: Record<string, unknown> = {
    public_token_hash: publicTokenHash,
    owner_token_hash: ownerTokenHash,
    project_title: snapshot.projectTitle,
    brief_snapshot: snapshot,
    created_at: createdAt.toISOString(),
    expires_at: expiresAt.toISOString(),
  };
  if (input.workspaceId) {
    insertPayload.workspace_id = input.workspaceId;
  }
  if (input.projectId) {
    insertPayload.project_id = input.projectId;
  }

  const { data: shareRow, error: insertError } = await db
    .from("brief_shares")
    .insert(insertPayload)
    .select("id, created_at, expires_at")
    .single();

  if (insertError || !shareRow) {
    throw new ShareServiceError(
      "DATABASE_ERROR",
      500,
      "Unable to persist the client review link. Please check database migration status."
    );
  }

  const { error: eventError } = await db.from("brief_share_events").insert({
    share_id: shareRow.id,
    event_type: "share_created",
    payload: {
      expiresAt: shareRow.expires_at,
      questionCount: snapshot.clientQuestions.length,
    },
  });

  if (eventError) {
    throw new ShareServiceError(
      "DATABASE_ERROR",
      500,
      "Review link created, but initial audit event could not be recorded."
    );
  }

  const cleanOrigin = input.baseOrigin.replace(/\/+$/, "");

  return {
    shareId: shareRow.id,
    publicToken,
    // Public URL NEVER includes the owner token.
    publicUrl: `${cleanOrigin}/review/${encodeURIComponent(publicToken)}`,
    ownerToken,
    createdAt: shareRow.created_at,
    expiresAt: shareRow.expires_at,
  };
}

export async function getPublicShareView(
  publicToken: string,
  client?: SupabaseClient
): Promise<PublicShareView> {
  const db = client ?? getSupabaseAdminClient();
  const tokenHash = hashToken(publicToken);

  const { data: row, error } = await db
    .from("brief_shares")
    .select("id, project_title, brief_snapshot, created_at, expires_at, revoked_at")
    .eq("public_token_hash", tokenHash)
    .maybeSingle<Omit<ShareRow, "public_token_hash" | "owner_token_hash">>();

  if (error) {
    throw new ShareServiceError(
      "DATABASE_ERROR",
      500,
      "Unable to load the client review session."
    );
  }

  if (!row) {
    throw new ShareServiceError(
      "NOT_FOUND",
      404,
      "This review link is invalid or does not exist."
    );
  }

  const status = computeShareStatus(row);

  let previousResponses: PublicShareView["previousResponses"] = [];
  if (status === "active") {
    const { data: events } = await db
      .from("brief_share_events")
      .select("id, share_id, event_type, payload, created_at")
      .eq("share_id", row.id)
      .eq("event_type", "client_response")
      .order("created_at", { ascending: true });

    if (events) {
      previousResponses = (events as ShareEventRow[]).map((ev) => ({
        eventId: ev.id,
        submittedAt: ev.created_at,
        response: ev.payload as unknown as ClientResponsePayload,
      }));
    }
  }

  return {
    shareId: row.id,
    status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    snapshot: row.brief_snapshot,
    previousResponses,
  };
}

export async function submitClientResponse(input: {
  publicToken: string;
  response: ClientResponsePayload;
  client?: SupabaseClient;
}): Promise<{ eventId: string; submittedAt: string }> {
  const db = input.client ?? getSupabaseAdminClient();
  const tokenHash = hashToken(input.publicToken);

  const { data: row, error } = await db
    .from("brief_shares")
    .select("id, brief_snapshot, expires_at, revoked_at")
    .eq("public_token_hash", tokenHash)
    .maybeSingle<Pick<ShareRow, "id" | "brief_snapshot" | "expires_at" | "revoked_at">>();

  if (error) {
    throw new ShareServiceError(
      "DATABASE_ERROR",
      500,
      "Unable to validate this review link."
    );
  }

  if (!row) {
    throw new ShareServiceError(
      "NOT_FOUND",
      404,
      "This review link is invalid or does not exist."
    );
  }

  const status = computeShareStatus(row);
  if (status === "revoked") {
    throw new ShareServiceError(
      "LINK_REVOKED",
      410,
      "This review link has been revoked by the project owner."
    );
  }
  if (status === "expired") {
    throw new ShareServiceError(
      "LINK_EXPIRED",
      410,
      "This review link has expired and no longer accepts responses."
    );
  }

  const refCheck = validateClientSubmissionReferences(
    row.brief_snapshot,
    input.response
  );
  if (!refCheck.valid) {
    throw new ShareServiceError(
      "INVALID_INPUT",
      400,
      refCheck.message ?? "Invalid question or requirement reference."
    );
  }

  // Always append a new immutable history event; never overwrite earlier answers.
  const { data: eventRow, error: insertError } = await db
    .from("brief_share_events")
    .insert({
      share_id: row.id,
      event_type: "client_response",
      payload: input.response,
    })
    .select("id, created_at")
    .single();

  if (insertError || !eventRow) {
    throw new ShareServiceError(
      "DATABASE_ERROR",
      500,
      "Could not save your clarification responses. Please try again."
    );
  }

  return {
    eventId: eventRow.id,
    submittedAt: eventRow.created_at,
  };
}

async function authorizeOwnerShare(
  shareId: string,
  ownerToken: string | null,
  db: SupabaseClient,
  workspaceId?: string | null
): Promise<ShareRow> {
  if (!ownerToken && !workspaceId) {
    throw new ShareServiceError(
      "UNAUTHORIZED",
      401,
      "Owner authorization token is required."
    );
  }

  const selectCols = workspaceId
    ? "id, public_token_hash, owner_token_hash, project_title, brief_snapshot, created_at, expires_at, revoked_at, workspace_id, project_id"
    : "id, public_token_hash, owner_token_hash, project_title, brief_snapshot, created_at, expires_at, revoked_at";

  const { data: row, error } = await db
    .from("brief_shares")
    .select(selectCols)
    .eq("id", shareId)
    .maybeSingle<ShareRow>();

  if (error) {
    throw new ShareServiceError(
      "DATABASE_ERROR",
      500,
      "Unable to verify share ownership."
    );
  }

  if (!row) {
    throw new ShareServiceError("NOT_FOUND", 404, "Review link not found.");
  }

  const matchesToken =
    Boolean(ownerToken) &&
    safeCompareHashes(hashToken(ownerToken!), row.owner_token_hash);
  const matchesWorkspace =
    Boolean(workspaceId) &&
    Boolean(row.workspace_id) &&
    row.workspace_id === workspaceId;

  if (!matchesToken && !matchesWorkspace) {
    throw new ShareServiceError(
      "UNAUTHORIZED",
      401,
      "Invalid owner authorization token for this review link."
    );
  }

  return row;
}

export async function getOwnerShareStatus(input: {
  shareId: string;
  ownerToken: string | null;
  workspaceId?: string | null;
  client?: SupabaseClient;
}): Promise<OwnerShareStatus> {
  const db = input.client ?? getSupabaseAdminClient();
  const row = await authorizeOwnerShare(
    input.shareId,
    input.ownerToken,
    db,
    input.workspaceId
  );

  const { data: eventsData, error } = await db
    .from("brief_share_events")
    .select("id, share_id, event_type, payload, created_at")
    .eq("share_id", row.id)
    .order("created_at", { ascending: true });

  if (error) {
    throw new ShareServiceError(
      "DATABASE_ERROR",
      500,
      "Unable to retrieve clarification history."
    );
  }

  const events = ((eventsData ?? []) as ShareEventRow[]).map(mapEventRow);
  const answeredSet = new Set<string>();
  const reviewedSet = new Set<string>();

  for (const event of events) {
    if (event.eventType === "client_response") {
      const answers = (event.payload as { questionAnswers?: Array<{ questionId: string }> })
        .questionAnswers;
      if (Array.isArray(answers)) {
        for (const a of answers) {
          if (typeof a?.questionId === "string") answeredSet.add(a.questionId);
        }
      }
    } else if (event.eventType === "response_reviewed") {
      const targetId = (event.payload as { responseEventId?: unknown }).responseEventId;
      if (typeof targetId === "string") {
        reviewedSet.add(targetId);
      }
    }
  }

  return {
    shareId: row.id,
    projectTitle: row.project_title,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    status: computeShareStatus(row),
    totalQuestions: row.brief_snapshot.clientQuestions.length,
    answeredQuestionIds: Array.from(answeredSet),
    reviewedResponseEventIds: Array.from(reviewedSet),
    events,
  };
}

export async function markResponseReviewed(input: {
  shareId: string;
  ownerToken: string | null;
  eventId: string;
  workspaceId?: string | null;
  client?: SupabaseClient;
}): Promise<{ reviewedAt: string }> {
  const db = input.client ?? getSupabaseAdminClient();
  const row = await authorizeOwnerShare(
    input.shareId,
    input.ownerToken,
    db,
    input.workspaceId
  );

  // Confirm the event actually belongs to this share (prevents cross-share reference)
  const { data: targetEvent, error: lookupError } = await db
    .from("brief_share_events")
    .select("id, event_type")
    .eq("id", input.eventId)
    .eq("share_id", row.id)
    .maybeSingle();

  if (lookupError || !targetEvent || targetEvent.event_type !== "client_response") {
    throw new ShareServiceError(
      "NOT_FOUND",
      404,
      "Client response event not found for this share link."
    );
  }

  const { data: inserted, error: insertError } = await db
    .from("brief_share_events")
    .insert({
      share_id: row.id,
      event_type: "response_reviewed",
      payload: { responseEventId: input.eventId },
    })
    .select("created_at")
    .single();

  if (insertError || !inserted) {
    throw new ShareServiceError(
      "DATABASE_ERROR",
      500,
      "Could not record review confirmation."
    );
  }

  return { reviewedAt: inserted.created_at };
}

export async function revokeShareSession(input: {
  shareId: string;
  ownerToken: string | null;
  workspaceId?: string | null;
  client?: SupabaseClient;
}): Promise<{ revokedAt: string }> {
  const db = input.client ?? getSupabaseAdminClient();
  const row = await authorizeOwnerShare(
    input.shareId,
    input.ownerToken,
    db,
    input.workspaceId
  );

  if (row.revoked_at) {
    return { revokedAt: row.revoked_at };
  }

  const revokedAt = new Date().toISOString();
  const { error: updateError } = await db
    .from("brief_shares")
    .update({ revoked_at: revokedAt })
    .eq("id", row.id);

  if (updateError) {
    throw new ShareServiceError(
      "DATABASE_ERROR",
      500,
      "Could not revoke this review link."
    );
  }

  await db.from("brief_share_events").insert({
    share_id: row.id,
    event_type: "share_revoked",
    payload: { revokedAt },
  });

  return { revokedAt };
}
