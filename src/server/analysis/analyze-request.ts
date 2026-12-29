import "server-only";
import type { BriefAnalysisResult } from "@/types";
import { MIN_AUDIT_BUDGET_MS } from "@/lib/constants";
import {
  generateStructuredJson,
  getGeminiConfig,
  type StructuredGenerationOptions,
  type StructuredGenerationResult,
} from "@/server/ai/gemini-client";
import {
  BRIEF_ANALYSIS_JSON_SCHEMA,
  BRIEF_ANALYSIS_SYSTEM_INSTRUCTION,
  buildBriefAnalysisPrompt,
} from "@/server/ai/prompts/brief-analysis";
import { validateRawGeminiAnalysis } from "@/server/validation/analysis-validator";
import { normalizeAnalysisResults } from "@/server/analysis/normalize-results";
import type { SemanticAuditRunner } from "@/server/evidence/verify-semantic-support";

export interface AnalyzeClientRequestDeps {
  generateJson?: (
    options: StructuredGenerationOptions
  ) => Promise<StructuredGenerationResult>;
  semanticAuditRunner?: SemanticAuditRunner;
  routeBudgetMs?: number;
  primaryTimeoutMs?: number;
  auditTimeoutMs?: number;
  now?: () => number;
}

/**
 * End-to-end server-side BriefReady analysis pipeline with bounded execution:
 * 1. Allocates an overall route budget safely inside Vercel's 60s maxDuration.
 * 2. Runs primary structured extraction with its dedicated timeout budget.
 * 3. Validates raw JSON structure, types, and global tempId uniqueness.
 * 4. Verifies supporting quotations deterministically in source text.
 * 5. Runs secondary semantic verification only if sufficient budget remains;
 *    otherwise skips safely into conservative fallback (never approving Confirmed).
 * 6. Enforces downgrade rules, deliverable traceability, and question references.
 */
export async function analyzeClientRequest(
  requestText: string,
  deps: AnalyzeClientRequestDeps = {}
): Promise<BriefAnalysisResult> {
  const config = getGeminiConfig();
  const generateJson = deps.generateJson ?? generateStructuredJson;
  const now = deps.now ?? Date.now;

  const routeBudgetMs = deps.routeBudgetMs ?? config.routeBudgetMs;
  const configuredPrimaryMs = deps.primaryTimeoutMs ?? config.primaryTimeoutMs;
  const configuredAuditMs = deps.auditTimeoutMs ?? config.auditTimeoutMs;

  const deadlineMs = now() + routeBudgetMs;
  const primaryTimeoutMs = Math.max(
    500,
    Math.min(configuredPrimaryMs, deadlineMs - now() - MIN_AUDIT_BUDGET_MS)
  );

  const aiResponse = await generateJson({
    systemInstruction: BRIEF_ANALYSIS_SYSTEM_INSTRUCTION,
    input: buildBriefAnalysisPrompt(requestText),
    schema: BRIEF_ANALYSIS_JSON_SCHEMA,
    temperature: 0.1,
    timeoutMs: primaryTimeoutMs,
    stage: "primary",
  });

  const validatedRaw = validateRawGeminiAnalysis(aiResponse.text);

  const remainingMs = deadlineMs - now();
  const serializationReserveMs = 1500;
  const availableAuditMs = remainingMs - serializationReserveMs;

  const shouldSkipAudit = availableAuditMs < MIN_AUDIT_BUDGET_MS;
  const auditTimeoutMs = shouldSkipAudit
    ? undefined
    : Math.min(configuredAuditMs, availableAuditMs);

  return normalizeAnalysisResults({
    originalRequest: requestText,
    raw: validatedRaw,
    modelUsed: aiResponse.model,
    semanticAuditRunner: deps.semanticAuditRunner,
    auditTimeoutMs,
    skipAuditReason: shouldSkipAudit
      ? "Insufficient execution time remained for the independent semantic audit; potentially confirmed requirements remain Unclear pending review."
      : undefined,
  });
}
