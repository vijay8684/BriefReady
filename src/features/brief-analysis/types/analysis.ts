export type RequirementClassification = "confirmed" | "unclear";
export type RequirementKind =
  | "feature"
  | "deliverable"
  | "constraint"
  | "technology"
  | "design"
  | "non_functional";
export type PriorityLevel = "high" | "medium" | "low";
export type ImpactLevel = "high" | "medium" | "low";
export type UncertaintyLevel = "high" | "medium" | "low";
export type QuoteMatchType = "exact" | "normalized" | "not_found";
export type SemanticSupportStatus = "supported" | "partial" | "unsupported";
export type DeliverableStatus = "included" | "conditional";

export interface SourceSpan {
  quote: string;
  start: number;
  end: number;
  verified: boolean;
  matchType: QuoteMatchType;
}

export interface SemanticSupportCheck {
  status: SemanticSupportStatus;
  confidence: PriorityLevel;
  rationale: string;
  checkedBy: "gemini_and_heuristic" | "heuristic_fallback";
}

export interface EvidenceRecord {
  quote: string;
  sourceSpan: SourceSpan;
  semanticSupport: SemanticSupportCheck;
}

export type ManualDecision = "accepted" | "flagged_unclear";
export type SemanticCheckMode = "gemini" | "partial" | "heuristic";

export interface RequirementItem {
  id: string;
  title: string;
  statement: string;
  /** Original AI-extracted statement preserved when a user edits `statement`. */
  originalStatement?: string;
  /** Separates requirement kind from evidence classification (Confirmed/Unclear). */
  kind?: RequirementKind;
  classification: RequirementClassification;
  originalClassification: RequirementClassification;
  downgradeReason?: string;
  category: string;
  /** Original AI verification evidence record; retained even if user edits statement. */
  evidence: EvidenceRecord;
  /** True when the user modified `statement` after evidence verification. */
  evidenceStale?: boolean;
  /** Timestamp of the most recent user edit to `statement`. */
  editedAt?: string;
  /** Separate user judgment; never alters evidence verification status. */
  manualDecision?: ManualDecision;
  clarificationNeeded?: string;
}

export interface MissingDecisionItem {
  id: string;
  topic: string;
  description: string;
  whyItMatters: string;
  impact: ImpactLevel;
  category: string;
}

export interface ContradictionStatement {
  quote: string;
  sourceSpan: SourceSpan;
}

export interface ContradictionItem {
  id: string;
  topic: string;
  explanation: string;
  statementA: ContradictionStatement;
  statementB: ContradictionStatement;
}

export interface DeliverableItem {
  id: string;
  title: string;
  description: string;
  status: DeliverableStatus;
  originalStatus?: DeliverableStatus;
  traceabilityNote?: string;
  linkedRequirementIds: string[];
  completed: boolean;
}

export interface ClientQuestionItem {
  id: string;
  question: string;
  rationale: string;
  relatedType: "unclear_requirement" | "missing_decision" | "contradiction";
  relatedIds: string[];
  priority: PriorityLevel;
  priorityScore: number;
  blocking: boolean;
  impact: ImpactLevel;
  uncertainty: UncertaintyLevel;
}

export interface AnalysisMetadata {
  totalAtomicRequirements: number;
  downgradedCount: number;
  unverifiedQuoteCount: number;
  warnings: string[];
  semanticCheckMode: SemanticCheckMode;
}

export interface BriefAnalysisResult {
  id: string;
  analyzedAt: string;
  modelUsed: string;
  projectTitle: string;
  summary: string;
  originalRequest: string;
  confirmedRequirements: RequirementItem[];
  unclearRequirements: RequirementItem[];
  missingDecisions: MissingDecisionItem[];
  contradictions: ContradictionItem[];
  deliverables: DeliverableItem[];
  clientQuestions: ClientQuestionItem[];
  metadata: AnalysisMetadata;
}

export interface AnalyzeRequestPayload {
  requestText: string;
}

export type BriefAnalysisStatus = "idle" | "loading" | "success" | "error";
