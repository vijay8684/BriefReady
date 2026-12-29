import "server-only";
import type { BriefAnalysisResult } from "@/types";
import { generateStructuredJson } from "@/server/ai/gemini-client";
import {
  BRIEF_ANALYSIS_JSON_SCHEMA,
  BRIEF_ANALYSIS_SYSTEM_INSTRUCTION,
  buildBriefAnalysisPrompt,
} from "@/server/ai/prompts/brief-analysis";
import { validateRawGeminiAnalysis } from "@/server/validation/analysis-validator";
import { normalizeAnalysisResults } from "@/server/analysis/normalize-results";

/**
 * End-to-end server-side BriefReady analysis pipeline:
 * 1. Request structured extraction & classification from Gemini
 * 2. Validate raw JSON structure and types with Zod
 * 3. Verify supporting quotations deterministically in source text
 * 4. Run separate semantic-support verification pass
 * 5. Apply strict downgrade rules & prioritise client questions
 */
export async function analyzeClientRequest(
  requestText: string
): Promise<BriefAnalysisResult> {
  const aiResponse = await generateStructuredJson({
    systemInstruction: BRIEF_ANALYSIS_SYSTEM_INSTRUCTION,
    input: buildBriefAnalysisPrompt(requestText),
    schema: BRIEF_ANALYSIS_JSON_SCHEMA,
    temperature: 0.1,
  });

  const validatedRaw = validateRawGeminiAnalysis(aiResponse.text);

  return normalizeAnalysisResults({
    originalRequest: requestText,
    raw: validatedRaw,
    modelUsed: aiResponse.model,
  });
}
