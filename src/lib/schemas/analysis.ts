import { z } from "zod";
import { REQUEST_LIMITS } from "@/lib/constants";

export const analyzeRequestSchema = z.object({
  requestText: z
    .string()
    .trim()
    .min(
      REQUEST_LIMITS.MIN_LENGTH,
      `Please enter at least ${REQUEST_LIMITS.MIN_LENGTH} characters describing the client request.`
    )
    .max(
      REQUEST_LIMITS.MAX_LENGTH,
      `Client request must be ${REQUEST_LIMITS.MAX_LENGTH.toLocaleString()} characters or fewer.`
    ),
});

export const classificationSchema = z.enum(["confirmed", "unclear"]);
export const requirementKindSchema = z.enum([
  "feature",
  "deliverable",
  "constraint",
  "technology",
  "design",
  "non_functional",
]);
export const levelSchema = z.enum(["high", "medium", "low"]);
export const semanticStatusSchema = z.enum(["supported", "partial", "unsupported"]);
export const deliverableStatusSchema = z.enum(["included", "conditional"]);
export const questionRelationSchema = z.enum([
  "unclear_requirement",
  "missing_decision",
  "contradiction",
]);

/**
 * Schema for the raw structured JSON returned by Gemini's primary analysis pass.
 * Note: Zod validates structure and types only — quotation existence and semantic
 * support are verified separately in src/server/evidence/.
 */
export const rawGeminiRequirementSchema = z.object({
  tempId: z.string().min(1).max(64),
  title: z.string().min(2).max(160),
  statement: z.string().min(5).max(800),
  kind: requirementKindSchema.optional(),
  classification: classificationSchema,
  category: z.string().min(2).max(60),
  quote: z.string().min(1).max(1200),
  clarificationNeeded: z.string().max(500).optional(),
});

export const rawGeminiMissingDecisionSchema = z.object({
  tempId: z.string().min(1).max(64),
  topic: z.string().min(2).max(160),
  description: z.string().min(5).max(700),
  whyItMatters: z.string().min(5).max(500),
  impact: levelSchema,
  category: z.string().min(2).max(60),
});

export const rawGeminiContradictionSchema = z.object({
  tempId: z.string().min(1).max(64),
  topic: z.string().min(2).max(160),
  explanation: z.string().min(5).max(700),
  quoteA: z.string().min(1).max(1000),
  quoteB: z.string().min(1).max(1000),
});

export const rawGeminiDeliverableSchema = z.object({
  tempId: z.string().min(1).max(64),
  title: z.string().min(2).max(160),
  description: z.string().min(5).max(600),
  status: deliverableStatusSchema,
  linkedRequirementTempIds: z.array(z.string().max(64)).max(20).default([]),
});

export const rawGeminiQuestionSchema = z.object({
  question: z.string().min(8).max(400),
  rationale: z.string().min(5).max(400),
  relatedType: questionRelationSchema,
  relatedTempIds: z.array(z.string().max(64)).max(10).default([]),
  blocking: z.boolean(),
  impact: levelSchema,
  uncertainty: levelSchema,
});

export const rawGeminiAnalysisSchema = z.object({
  projectTitle: z.string().min(2).max(120),
  summary: z.string().min(10).max(800),
  requirements: z.array(rawGeminiRequirementSchema).max(60),
  missingDecisions: z.array(rawGeminiMissingDecisionSchema).max(30),
  contradictions: z.array(rawGeminiContradictionSchema).max(20).default([]),
  deliverables: z.array(rawGeminiDeliverableSchema).max(40),
  clientQuestions: z.array(rawGeminiQuestionSchema).max(30),
});

/**
 * Schema for the separate semantic-support verification pass.
 */
export const rawSemanticCheckItemSchema = z.object({
  tempId: z.string().min(1).max(64),
  status: semanticStatusSchema,
  confidence: levelSchema,
  rationale: z.string().min(5).max(400),
});

export const rawSemanticVerificationSchema = z.object({
  checks: z.array(rawSemanticCheckItemSchema).max(60),
});

/**
 * Schema for the verified API output returned to the frontend.
 */
export const sourceSpanSchema = z.object({
  quote: z.string(),
  start: z.number().int(),
  end: z.number().int(),
  verified: z.boolean(),
  matchType: z.enum(["exact", "normalized", "not_found"]),
});

export const semanticSupportSchema = z.object({
  status: semanticStatusSchema,
  confidence: levelSchema,
  rationale: z.string(),
  checkedBy: z.enum(["gemini_and_heuristic", "heuristic_fallback"]),
});

export const requirementItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  statement: z.string(),
  originalStatement: z.string().optional(),
  kind: requirementKindSchema.optional(),
  classification: classificationSchema,
  originalClassification: classificationSchema,
  downgradeReason: z.string().optional(),
  category: z.string(),
  evidence: z.object({
    quote: z.string(),
    sourceSpan: sourceSpanSchema,
    semanticSupport: semanticSupportSchema,
  }),
  evidenceStale: z.boolean().optional(),
  editedAt: z.string().optional(),
  manualDecision: z.enum(["accepted", "flagged_unclear"]).optional(),
  clarificationNeeded: z.string().optional(),
});

export const missingDecisionItemSchema = z.object({
  id: z.string(),
  topic: z.string(),
  description: z.string(),
  whyItMatters: z.string(),
  impact: levelSchema,
  category: z.string(),
});

export const contradictionItemSchema = z.object({
  id: z.string(),
  topic: z.string(),
  explanation: z.string(),
  statementA: z.object({ quote: z.string(), sourceSpan: sourceSpanSchema }),
  statementB: z.object({ quote: z.string(), sourceSpan: sourceSpanSchema }),
});

export const deliverableItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  status: deliverableStatusSchema,
  originalStatus: deliverableStatusSchema.optional(),
  traceabilityNote: z.string().optional(),
  linkedRequirementIds: z.array(z.string()),
  completed: z.boolean(),
});

export const clientQuestionItemSchema = z.object({
  id: z.string(),
  question: z.string(),
  rationale: z.string(),
  relatedType: questionRelationSchema,
  relatedIds: z.array(z.string()),
  priority: levelSchema,
  priorityScore: z.number().min(0).max(100),
  blocking: z.boolean(),
  impact: levelSchema,
  uncertainty: levelSchema,
});

export const briefAnalysisResultSchema = z.object({
  id: z.string(),
  analyzedAt: z.string(),
  modelUsed: z.string(),
  projectTitle: z.string(),
  summary: z.string(),
  originalRequest: z.string(),
  confirmedRequirements: z.array(requirementItemSchema),
  unclearRequirements: z.array(requirementItemSchema),
  missingDecisions: z.array(missingDecisionItemSchema),
  contradictions: z.array(contradictionItemSchema),
  deliverables: z.array(deliverableItemSchema),
  clientQuestions: z.array(clientQuestionItemSchema),
  metadata: z.object({
    totalAtomicRequirements: z.number().int().min(0),
    downgradedCount: z.number().int().min(0),
    unverifiedQuoteCount: z.number().int().min(0),
    warnings: z.array(z.string()),
    semanticCheckMode: z.enum(["gemini", "partial", "heuristic"]),
  }),
});

export type RawGeminiAnalysis = z.infer<typeof rawGeminiAnalysisSchema>;
export type RawGeminiRequirement = z.infer<typeof rawGeminiRequirementSchema>;
export type RawGeminiMissingDecision = z.infer<typeof rawGeminiMissingDecisionSchema>;
export type RawGeminiContradiction = z.infer<typeof rawGeminiContradictionSchema>;
export type RawGeminiDeliverable = z.infer<typeof rawGeminiDeliverableSchema>;
export type RawGeminiQuestion = z.infer<typeof rawGeminiQuestionSchema>;
export type RawSemanticVerification = z.infer<typeof rawSemanticVerificationSchema>;
