export type ExecutionTaskStatus =
  | "not_started"
  | "in_progress"
  | "completed"
  | "blocked";

export type ExecutionTaskOrigin =
  | "requirement"
  | "prerequisite"
  | "recommendation";

export type ProposalApprovalStatus =
  | "client_specified"
  | "pending_approval"
  | "approved"
  | "rejected";

export interface TechStackRecommendation {
  id: string;
  layer: string;
  recommended: string;
  rationale: string;
  source: "client_specified" | "ai_proposed";
  quote?: string;
  quoteVerified?: boolean;
  alternatives?: string[];
  approvalStatus: ProposalApprovalStatus;
}

export interface DesignPreferenceItem {
  aspect: string;
  value: string;
  quote?: string;
  quoteVerified?: boolean;
}

export interface DesignDirectionRecommendation {
  status: "client_specified" | "open_decision";
  clientPreferences: DesignPreferenceItem[];
  proposedDirection: {
    mood: string;
    colors: string;
    typography: string;
    layout: string;
    spacing: string;
  };
  rationale: string;
  approvalStatus: ProposalApprovalStatus;
}

export interface EngineeringPracticeItem {
  practice: string;
  rationale: string;
  appliesToPhase: string;
}

export interface ExecutionStepItem {
  id: string;
  stepNumber: number;
  phase: string;
  title: string;
  whatToDo: string;
  whyNecessary: string;
  toolsAndTech: string[];
  origin: ExecutionTaskOrigin;
  linkedRequirementIds: string[];
  dependencies: string[];
  expectedOutput: string;
  completionCriteria: string;
  recommendedTests: string[];
  risksOrDecisions: string[];
  blockedByPendingDecision: boolean;
  status: ExecutionTaskStatus;
  notes?: string;
  /** Suggested PERT defaults so Step 5 shares the exact same task IDs. */
  optimisticHours?: number;
  mostLikelyHours?: number;
  pessimisticHours?: number;
}

export interface ProjectExecutionPlan {
  id: string;
  generatedAt: string;
  modelUsed: string;
  projectType: string;
  overview: string;
  techStack: TechStackRecommendation[];
  designDirection: DesignDirectionRecommendation;
  engineeringPractices: EngineeringPracticeItem[];
  steps: ExecutionStepItem[];
  baselineConfirmedIds: string[];
  baselineRequirementHashes: Record<string, string>;
  isStale?: boolean;
  staleReason?: string;
}

export type ScopeDecision = "included" | "conditional" | "excluded";

export interface ScopeApprovalRecord {
  requirementId: string;
  decision: ScopeDecision;
  updatedAt: string;
  note?: string;
}

export type WorkflowStepId =
  | "understand"
  | "clarify"
  | "scope"
  | "plan"
  | "estimate"
  | "export";

export type WorkflowStepState =
  | "not_started"
  | "in_progress"
  | "needs_attention"
  | "completed"
  | "blocked";
