import type {
  ClientQuestionItem,
  MissingDecisionItem,
  RequirementItem,
} from "@/features/brief-analysis/types/analysis";

export type InterpretationFeedback = "correct" | "needs_correction";

export interface ShareSnapshotRequirement {
  id: string;
  title: string;
  statement: string;
  classification: "confirmed" | "unclear";
  category: string;
  quote: string;
  clarificationNeeded?: string;
}

export interface ShareSnapshotQuestion {
  id: string;
  question: string;
  rationale: string;
  relatedType: ClientQuestionItem["relatedType"];
  relatedIds: string[];
  priority: ClientQuestionItem["priority"];
  blocking: boolean;
}

/**
 * Client-safe snapshot persisted in `brief_shares.brief_snapshot`.
 * Intentionally excludes internal freelancer estimates, owner credentials,
 * and private raw drafts.
 */
export interface PublicBriefSnapshot {
  projectTitle: string;
  summary: string;
  confirmedRequirements: ShareSnapshotRequirement[];
  unclearRequirements: ShareSnapshotRequirement[];
  missingDecisions: Array<
    Pick<MissingDecisionItem, "id" | "topic" | "description" | "impact" | "category">
  >;
  clientQuestions: ShareSnapshotQuestion[];
}

export interface ClientQuestionAnswer {
  questionId: string;
  answer: string;
}

export interface ClientRequirementFeedback {
  requirementId: string;
  feedback: InterpretationFeedback;
  note?: string;
}

export interface ClientResponsePayload {
  questionAnswers: ClientQuestionAnswer[];
  requirementFeedback: ClientRequirementFeedback[];
  additionalNote?: string;
  respondentName?: string;
}

export type ShareEventType =
  | "share_created"
  | "client_response"
  | "share_revoked"
  | "response_reviewed";

export interface ShareEventRecord {
  id: string;
  shareId: string;
  eventType: ShareEventType;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface OwnerShareStatus {
  shareId: string;
  projectTitle: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  status: "active" | "expired" | "revoked";
  totalQuestions: number;
  answeredQuestionIds: string[];
  reviewedResponseEventIds: string[];
  events: ShareEventRecord[];
}

export interface PublicShareView {
  shareId: string;
  status: "active" | "expired" | "revoked";
  expiresAt: string;
  createdAt: string;
  snapshot: PublicBriefSnapshot;
  previousResponses: Array<{
    eventId: string;
    submittedAt: string;
    response: ClientResponsePayload;
  }>;
}

export interface CreatedShareResponse {
  shareId: string;
  publicToken: string;
  publicUrl: string;
  ownerToken: string;
  createdAt: string;
  expiresAt: string;
}

export function buildPublicBriefSnapshot(input: {
  projectTitle: string;
  summary: string;
  confirmedRequirements: RequirementItem[];
  unclearRequirements: RequirementItem[];
  missingDecisions: MissingDecisionItem[];
  clientQuestions: ClientQuestionItem[];
}): PublicBriefSnapshot {
  const mapReq = (item: RequirementItem): ShareSnapshotRequirement => ({
    id: item.id,
    title: item.title,
    statement: item.statement,
    classification: item.classification,
    category: item.category,
    quote: item.evidence.quote,
    clarificationNeeded: item.clarificationNeeded,
  });

  return {
    projectTitle: input.projectTitle,
    summary: input.summary,
    confirmedRequirements: input.confirmedRequirements.map(mapReq),
    unclearRequirements: input.unclearRequirements.map(mapReq),
    missingDecisions: input.missingDecisions.map((m) => ({
      id: m.id,
      topic: m.topic,
      description: m.description,
      impact: m.impact,
      category: m.category,
    })),
    clientQuestions: input.clientQuestions.map((q) => ({
      id: q.id,
      question: q.question,
      rationale: q.rationale,
      relatedType: q.relatedType,
      relatedIds: q.relatedIds,
      priority: q.priority,
      blocking: q.blocking,
    })),
  };
}
