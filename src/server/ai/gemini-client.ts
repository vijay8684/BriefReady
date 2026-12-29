import "server-only";
import { GoogleGenAI } from "@google/genai";
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GEMINI_TIMEOUT_MS,
} from "@/lib/constants";

export class GeminiClientError extends Error {
  constructor(
    public readonly code:
      | "AI_NOT_CONFIGURED"
      | "AI_TIMEOUT"
      | "AI_SERVICE_ERROR",
    message: string
  ) {
    super(message);
    this.name = "GeminiClientError";
  }
}

export function getGeminiConfig(): {
  apiKey: string;
  model: string;
  timeoutMs: number;
} {
  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const parsedTimeout = Number(process.env.GEMINI_TIMEOUT_MS);
  const timeoutMs =
    Number.isFinite(parsedTimeout) && parsedTimeout >= 5000 && parsedTimeout <= 120000
      ? parsedTimeout
      : DEFAULT_GEMINI_TIMEOUT_MS;

  return { apiKey, model, timeoutMs };
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export interface StructuredGenerationOptions {
  systemInstruction: string;
  input: string;
  schema: Record<string, unknown>;
  temperature?: number;
}

export interface StructuredGenerationResult {
  text: string;
  model: string;
}

/**
 * Runs a server-side structured JSON call through the official @google/genai
 * Interactions API. `store: false` avoids retaining raw client requests.
 */
export async function generateStructuredJson(
  options: StructuredGenerationOptions
): Promise<StructuredGenerationResult> {
  const { apiKey, model, timeoutMs } = getGeminiConfig();
  if (!apiKey) {
    throw new GeminiClientError(
      "AI_NOT_CONFIGURED",
      "GEMINI_API_KEY is not configured on the server. Add it to .env.local and restart the server."
    );
  }

  const client = new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: timeoutMs,
    },
  });

  try {
    const interaction = await client.interactions.create({
      model,
      system_instruction: options.systemInstruction,
      input: options.input,
      store: false,
      generation_config: {
        temperature: options.temperature ?? 0.1,
      },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: options.schema,
      },
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      throw new GeminiClientError(
        "AI_SERVICE_ERROR",
        "Gemini returned an empty response for this request."
      );
    }

    return { text, model };
  } catch (err: unknown) {
    if (err instanceof GeminiClientError) {
      throw err;
    }

    const message = err instanceof Error ? err.message : String(err);
    const normalized = message.toLowerCase();

    if (
      normalized.includes("timeout") ||
      normalized.includes("aborted") ||
      normalized.includes("deadline")
    ) {
      throw new GeminiClientError(
        "AI_TIMEOUT",
        "The AI analysis timed out before completing. Please try again with a shorter request or retry shortly."
      );
    }

    throw new GeminiClientError(
      "AI_SERVICE_ERROR",
      "Unable to reach the Gemini analysis service right now. Please try again shortly."
    );
  }
}
