import { z } from "zod";
import { requirementItemSchema } from "@/lib/schemas/analysis";

export const estimateCurrencySchema = z.enum(["INR", "USD", "EUR", "GBP"]);

export const estimateTaskSchema = z
  .object({
    id: z.string().min(1).max(64),
    name: z.string().trim().min(2).max(160),
    description: z.string().trim().min(3).max(800),
    linkedRequirementIds: z.array(z.string().min(1).max(64)).min(1).max(20),
    optimisticHours: z.number().finite().gt(0, "Optimistic hours must be > 0").max(2000),
    mostLikelyHours: z.number().finite().gt(0, "Most-likely hours must be > 0").max(2000),
    pessimisticHours: z.number().finite().gt(0, "Pessimistic hours must be > 0").max(4000),
    assumptions: z.array(z.string().trim().max(300)).max(10).default([]),
    dependencies: z.array(z.string().trim().max(64)).max(10).default([]),
  })
  .refine((t) => t.mostLikelyHours >= t.optimisticHours, {
    message: "Most-likely hours (M) must be >= optimistic hours (O).",
    path: ["mostLikelyHours"],
  })
  .refine((t) => t.pessimisticHours >= t.mostLikelyHours, {
    message: "Pessimistic hours (P) must be >= most-likely hours (M).",
    path: ["pessimisticHours"],
  });

export const rawGeminiEstimateTaskSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().min(3).max(800),
  linkedRequirementIds: z.array(z.string().min(1).max(64)).max(20),
  optimisticHours: z.number().finite().gt(0).max(2000),
  mostLikelyHours: z.number().finite().gt(0).max(2000),
  pessimisticHours: z.number().finite().gt(0).max(4000),
  assumptions: z.array(z.string().trim().max(300)).max(10).default([]),
  dependencies: z.array(z.string().trim().max(64)).max(10).default([]),
});

export const rawGeminiEstimateSchema = z.object({
  tasks: z.array(rawGeminiEstimateTaskSchema).max(30),
  notes: z.string().max(600).optional(),
});

export const generateEstimateRequestSchema = z.object({
  projectTitle: z.string().trim().min(2).max(160),
  summary: z.string().trim().min(2).max(1000),
  confirmedRequirements: z.array(requirementItemSchema).max(60),
  deliverables: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        title: z.string().min(1).max(200),
        description: z.string().max(600),
        status: z.enum(["included", "conditional"]),
        linkedRequirementIds: z.array(z.string().max(64)).max(20),
      })
    )
    .max(40)
    .default([]),
});

export type RawGeminiEstimate = z.infer<typeof rawGeminiEstimateSchema>;
export type GenerateEstimateRequest = z.infer<typeof generateEstimateRequestSchema>;
