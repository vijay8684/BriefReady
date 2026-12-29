export type RequirementClassification = "confirmed" | "unclear";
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

export interface RequirementItem {
  id: string;
  title: string;
  statement: string;
  classification: RequirementClassification;
  originalClassification: RequirementClassification;
  downgradeReason?: string;
  category: string;
  evidence: EvidenceRecord;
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
  semanticCheckMode: "gemini" | "heuristic";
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
