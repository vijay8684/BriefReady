import { z } from "zod";
import { briefAnalysisResultSchema } from "@/lib/schemas/analysis";

export const projectIdParamSchema = z.string().uuid("Invalid project ID.");

export const workflowStepIdSchema = z.enum([
  "understand",
  "clarify",
  "scope",
  "plan",
  "estimate",
  "export",
]);

const scopeApprovalRecordSchema = z.object({
  requirementId: z.string().min(1).max(120),
  decision: z.enum(["included", "conditional", "excluded", "pending"]),
  updatedAt: z.string().min(1).max(80),
});

export const createProjectRequestSchema = z.object({
  analysis: briefAnalysisResultSchema,
  activeStep: workflowStepIdSchema.optional(),
});

export const updateProjectRequestSchema = z
  .object({
    projectTitle: z.string().min(1).max(200).optional(),
    summary: z.string().max(1500).optional(),
    analysis: briefAnalysisResultSchema.optional(),
    scopeApprovals: z.record(z.string(), scopeApprovalRecordSchema).optional(),
    executionPlan: z.record(z.string(), z.unknown()).nullable().optional(),
    estimate: z.record(z.string(), z.unknown()).nullable().optional(),
    shareId: z.string().uuid().nullable().optional(),
    sharePublicUrl: z.string().url().max(600).nullable().optional(),
    activeStep: workflowStepIdSchema.optional(),
    hasExported: z.boolean().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: "At least one field must be provided to update the project.",
  });
