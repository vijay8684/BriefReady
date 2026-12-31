import { z } from "zod";
import { briefAnalysisResultSchema } from "@/lib/schemas/analysis";

export const createShareRequestSchema = z.object({
  analysis: briefAnalysisResultSchema,
  expiresInDays: z.number().int().min(1).max(30).default(7),
  projectId: z.string().uuid("Invalid project ID.").optional(),
});

export const clientQuestionAnswerSchema = z.object({
  questionId: z.string().trim().min(1).max(64),
  answer: z.string().trim().min(1).max(2000),
});

export const clientRequirementFeedbackSchema = z.object({
  requirementId: z.string().trim().min(1).max(64),
  feedback: z.enum(["correct", "needs_correction"]),
  note: z.string().trim().max(1000).optional(),
});

export const submitClientResponseSchema = z
  .object({
    questionAnswers: z.array(clientQuestionAnswerSchema).max(50).default([]),
    requirementFeedback: z.array(clientRequirementFeedbackSchema).max(60).default([]),
    additionalNote: z.string().trim().max(2000).optional(),
    respondentName: z.string().trim().max(120).optional(),
  })
  .refine(
    (val) =>
      val.questionAnswers.length > 0 ||
      val.requirementFeedback.length > 0 ||
      Boolean(val.additionalNote && val.additionalNote.length > 0),
    {
      message:
        "Please provide at least one answer, interpretation feedback, or note before submitting.",
    }
  );

export const ownerShareActionSchema = z.object({
  action: z.literal("mark_reviewed"),
  eventId: z.string().uuid("Invalid response event ID."),
});

export const shareIdParamSchema = z.string().uuid("Invalid share ID.");
export const publicTokenParamSchema = z
  .string()
  .trim()
  .min(32, "Invalid review token.")
  .max(128, "Invalid review token.")
  .regex(/^[A-Za-z0-9_-]+$/, "Invalid review token.");
