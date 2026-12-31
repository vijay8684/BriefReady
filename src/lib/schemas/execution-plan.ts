import { z } from "zod";
import { requirementItemSchema } from "@/lib/schemas/analysis";

export const rawTechStackItemSchema = z.object({
  layer: z.string().trim().min(2).max(80),
  recommended: z.string().trim().min(2).max(200),
  rationale: z.string().trim().min(5).max(500),
  source: z.enum(["client_specified", "ai_proposed"]),
  quote: z.string().max(500).optional(),
  alternatives: z.array(z.string().trim().max(120)).max(5).default([]),
});

export const rawDesignPreferenceSchema = z.object({
  aspect: z.string().trim().min(2).max(60),
  value: z.string().trim().min(2).max(200),
  quote: z.string().max(500).optional(),
});

export const rawDesignDirectionSchema = z.object({
  status: z.enum(["client_specified", "open_decision"]),
  clientPreferences: z.array(rawDesignPreferenceSchema).max(10).default([]),
  proposedDirection: z.object({
    mood: z.string().trim().min(2).max(200),
    colors: z.string().trim().min(2).max(200),
    typography: z.string().trim().min(2).max(200),
    layout: z.string().trim().min(2).max(250),
    spacing: z.string().trim().min(2).max(200),
  }),
  rationale: z.string().trim().min(5).max(500),
});

export const rawEngineeringPracticeSchema = z.object({
  practice: z.string().trim().min(2).max(100),
  rationale: z.string().trim().min(5).max(350),
  appliesToPhase: z.string().trim().min(2).max(100),
});

export const rawExecutionStepSchema = z.object({
  id: z.string().trim().min(1).max(64),
  phase: z.string().trim().min(2).max(100),
  title: z.string().trim().min(3).max(160),
  whatToDo: z.string().trim().min(10).max(1000),
  whyNecessary: z.string().trim().min(5).max(500),
  toolsAndTech: z.array(z.string().trim().max(80)).max(12).default([]),
  origin: z.enum(["requirement", "prerequisite", "recommendation"]),
  linkedRequirementIds: z.array(z.string().trim().max(64)).max(20).default([]),
  dependencies: z.array(z.string().trim().max(64)).max(12).default([]),
  expectedOutput: z.string().trim().min(3).max(400),
  completionCriteria: z.string().trim().min(5).max(500),
  recommendedTests: z.array(z.string().trim().max(200)).max(8).default([]),
  risksOrDecisions: z.array(z.string().trim().max(250)).max(8).default([]),
  blockedByPendingDecision: z.boolean().default(false),
  optimisticHours: z.number().finite().gt(0).max(500).optional(),
  mostLikelyHours: z.number().finite().gt(0).max(500).optional(),
  pessimisticHours: z.number().finite().gt(0).max(1000).optional(),
});

export const rawGeminiExecutionPlanSchema = z.object({
  projectType: z.string().trim().min(2).max(120),
  overview: z.string().trim().min(10).max(700),
  techStack: z.array(rawTechStackItemSchema).min(1).max(12),
  designDirection: rawDesignDirectionSchema,
  engineeringPractices: z.array(rawEngineeringPracticeSchema).max(14),
  steps: z.array(rawExecutionStepSchema).min(2).max(20),
});

export const generateExecutionPlanRequestSchema = z.object({
  projectTitle: z.string().trim().min(2).max(160),
  summary: z.string().trim().min(2).max(1000),
  originalRequest: z.string().trim().min(10).max(15000),
  confirmedRequirements: z.array(requirementItemSchema).max(60),
  unclearRequirements: z.array(requirementItemSchema).max(60).default([]),
  missingDecisions: z
    .array(
      z.object({
        id: z.string().max(64),
        topic: z.string().max(200),
        description: z.string().max(700),
        impact: z.enum(["high", "medium", "low"]),
      })
    )
    .max(30)
    .default([]),
  deliverables: z
    .array(
      z.object({
        id: z.string().max(64),
        title: z.string().max(200),
        description: z.string().max(600),
        status: z.enum(["included", "conditional"]),
        linkedRequirementIds: z.array(z.string().max(64)).max(20),
      })
    )
    .max(40)
    .default([]),
});

export type RawGeminiExecutionPlan = z.infer<typeof rawGeminiExecutionPlanSchema>;
export type GenerateExecutionPlanRequest = z.infer<
  typeof generateExecutionPlanRequestSchema
>;
