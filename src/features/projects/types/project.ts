import type { BriefAnalysisResult } from "@/features/brief-analysis/types/analysis";
import type { ProjectEstimate } from "@/features/estimation/types/estimate";
import type { OwnerShareStatus } from "@/features/client-review/types/share";
import type {
  ProjectExecutionPlan,
  ScopeApprovalRecord,
  WorkflowStepId,
} from "@/features/execution-plan/types/plan";

export interface ProjectSummaryItem {
  id: string;
  projectTitle: string;
  summary: string;
  createdAt: string;
  updatedAt: string;
  activeStep: WorkflowStepId;
  hasExported: boolean;
  shareId: string | null;
  shareStatus: "none" | "active" | "expired" | "revoked";
  totalQuestions: number;
  unansweredQuestions: number;
  totalResponses: number;
  unreadResponseCount: number;
  hasNewClientResponse: boolean;
}

export interface ProjectRecord {
  id: string;
  projectTitle: string;
  summary: string;
  originalRequest: string;
  analysis: BriefAnalysisResult;
  scopeApprovals: Record<string, ScopeApprovalRecord>;
  executionPlan: ProjectExecutionPlan | null;
  estimate: ProjectEstimate | null;
  shareId: string | null;
  sharePublicUrl: string | null;
  shareStatus: OwnerShareStatus | null;
  activeStep: WorkflowStepId;
  hasExported: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateProjectPayload {
  projectTitle?: string;
  summary?: string;
  analysis?: BriefAnalysisResult;
  scopeApprovals?: Record<string, ScopeApprovalRecord>;
  executionPlan?: ProjectExecutionPlan | null;
  estimate?: ProjectEstimate | null;
  shareId?: string | null;
  sharePublicUrl?: string | null;
  activeStep?: WorkflowStepId;
  hasExported?: boolean;
}
