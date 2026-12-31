export type {
  AnalysisMetadata,
  AnalyzeRequestPayload,
  BriefAnalysisResult,
  BriefAnalysisStatus,
  ClientQuestionItem,
  ContradictionItem,
  ContradictionStatement,
  DeliverableItem,
  DeliverableStatus,
  EvidenceRecord,
  ImpactLevel,
  ManualDecision,
  MissingDecisionItem,
  PriorityLevel,
  QuoteMatchType,
  RequirementClassification,
  RequirementItem,
  RequirementKind,
  SemanticCheckMode,
  SemanticSupportCheck,
  SemanticSupportStatus,
  SourceSpan,
  UncertaintyLevel,
} from "@/features/brief-analysis/types/analysis";

export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export type {
  EstimateCurrency,
  EstimateTask,
  ExternalExpenseItem,
  PertSummary,
  ProjectEstimate,
} from "@/features/estimation/types/estimate";

export type {
  ClientQuestionAnswer,
  ClientRequirementFeedback,
  ClientResponsePayload,
  CreatedShareResponse,
  InterpretationFeedback,
  OwnerShareStatus,
  PublicBriefSnapshot,
  PublicShareView,
  ShareEventRecord,
  ShareEventType,
  ShareSnapshotQuestion,
  ShareSnapshotRequirement,
} from "@/features/client-review/types/share";

export interface ApiErrorBody {
  code:
    | "INVALID_INPUT"
    | "INVALID_JSON"
    | "PAYLOAD_TOO_LARGE"
    | "RATE_LIMITED"
    | "RATE_LIMIT_UNAVAILABLE"
    | "DATABASE_NOT_CONFIGURED"
    | "MIGRATION_REQUIRED"
    | "DATABASE_ERROR"
    | "UNAUTHORIZED"
    | "NOT_FOUND"
    | "LINK_EXPIRED"
    | "LINK_REVOKED"
    | "INSUFFICIENT_SCOPE"
    | "AI_NOT_CONFIGURED"
    | "AI_TIMEOUT"
    | "AI_RESPONSE_INVALID"
    | "AI_SERVICE_ERROR"
    | "INTERNAL_ERROR";
  message: string;
  details?: ApiErrorDetail[];
}

export interface ApiSuccessResponse<T> {
  ok: true;
  data: T;
  requestId: string;
}

export interface ApiErrorResponse {
  ok: false;
  error: ApiErrorBody;
  requestId: string;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;
