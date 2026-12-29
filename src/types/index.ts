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

export interface ApiErrorBody {
  code:
    | "INVALID_INPUT"
    | "INVALID_JSON"
    | "PAYLOAD_TOO_LARGE"
    | "RATE_LIMITED"
    | "RATE_LIMIT_UNAVAILABLE"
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
