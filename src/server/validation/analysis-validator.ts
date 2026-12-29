import "server-only";
import {
  analyzeRequestSchema,
  rawGeminiAnalysisSchema,
  rawSemanticVerificationSchema,
  type RawGeminiAnalysis,
  type RawSemanticVerification,
} from "@/lib/schemas/analysis";
import type { AnalyzeRequestPayload, ApiErrorDetail } from "@/types";

export class ValidationError extends Error {
  constructor(
    public readonly code: "INVALID_INPUT" | "INVALID_JSON" | "AI_RESPONSE_INVALID",
    message: string,
    public readonly details?: ApiErrorDetail[]
  ) {
    super(message);
    this.name = "ValidationError";
  }
}

export function validateAnalyzeRequest(body: unknown): AnalyzeRequestPayload {
  const result = analyzeRequestSchema.safeParse(body);
  if (!result.success) {
    const details: ApiErrorDetail[] = result.error.issues.map((issue) => ({
      field: issue.path.join(".") || "requestText",
      message: issue.message,
    }));
    throw new ValidationError(
      "INVALID_INPUT",
      details[0]?.message ?? "Invalid request input.",
      details
    );
  }
  return result.data;
}

/**
 * Extracts a JSON object from raw model output, tolerating accidental markdown
 * code fences around valid JSON without mutating the payload content.
 */
export function parseModelJson(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const candidate = fencedMatch?.[1]?.trim() ?? trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
      } catch {
        // Fall through to ValidationError
      }
    }
    throw new ValidationError(
      "AI_RESPONSE_INVALID",
      "The analysis model returned malformed JSON that could not be parsed."
    );
  }
}

/**
 * Validates structural and type conformance of Gemini's primary analysis JSON.
 * NOTE: Zod checks shape/types only; quotation existence and semantic support
 * are verified separately by src/server/evidence/.
 */
export function validateRawGeminiAnalysis(rawText: string): RawGeminiAnalysis {
  const parsed = parseModelJson(rawText);
  const result = rawGeminiAnalysisSchema.safeParse(parsed);
  if (!result.success) {
    const details: ApiErrorDetail[] = result.error.issues
      .slice(0, 8)
      .map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      }));
    throw new ValidationError(
      "AI_RESPONSE_INVALID",
      "The analysis model returned an unexpected response structure.",
      details
    );
  }
  return result.data;
}

export function validateRawSemanticVerification(
  rawText: string
): RawSemanticVerification {
  const parsed = parseModelJson(rawText);
  const result = rawSemanticVerificationSchema.safeParse(parsed);
  if (!result.success) {
    throw new ValidationError(
      "AI_RESPONSE_INVALID",
      "Semantic verification response failed schema validation."
    );
  }
  return result.data;
}
