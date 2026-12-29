import "server-only";
import { GoogleGenAI } from "@google/genai";
import {
  DEFAULT_AUDIT_TIMEOUT_MS,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_PRIMARY_TIMEOUT_MS,
  DEFAULT_ROUTE_BUDGET_MS,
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

function parseClampedMs(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
    return Math.floor(parsed);
  }
  return fallback;
}

export function getGeminiConfig(): {
  apiKey: string;
  model: string;
  timeoutMs: number;
  primaryTimeoutMs: number;
  auditTimeoutMs: number;
  routeBudgetMs: number;
} {
  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const primaryTimeoutMs = parseClampedMs(
    process.env.GEMINI_PRIMARY_TIMEOUT_MS ?? process.env.GEMINI_TIMEOUT_MS,
    DEFAULT_PRIMARY_TIMEOUT_MS,
    1000,
    45000
  );
  const auditTimeoutMs = parseClampedMs(
    process.env.GEMINI_AUDIT_TIMEOUT_MS,
    DEFAULT_AUDIT_TIMEOUT_MS,
    1000,
    20000
  );

  return {
    apiKey,
    model,
    timeoutMs: primaryTimeoutMs,
    primaryTimeoutMs,
    auditTimeoutMs,
    routeBudgetMs: DEFAULT_ROUTE_BUDGET_MS,
  };
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export interface StructuredGenerationOptions {
  systemInstruction: string;
  input: string;
  schema: Record<string, unknown>;
  temperature?: number;
  timeoutMs?: number;
  stage?: "primary" | "audit";
}

export interface StructuredGenerationResult {
  text: string;
  model: string;
}

function runWithTimeout<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  stage: "primary" | "audit"
): Promise<T> {
  const controller = new AbortController();

  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      controller.abort();
      const label =
        stage === "audit" ? "Semantic verification" : "Primary AI analysis";
      reject(
        new GeminiClientError(
          "AI_TIMEOUT",
          `${label} timed out before completing. Please try again with a shorter request or retry shortly.`
        )
      );
    }, timeoutMs);

    operation(controller.signal).then(
      (result) => {
        clearTimeout(timer);
        resolve(result);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

/**
 * Runs a server-side structured JSON call through the official @google/genai
 * Interactions API with strict timeout enforcement. `store: false` avoids
 * retaining raw client requests.
 */
export async function generateStructuredJson(
  options: StructuredGenerationOptions
): Promise<StructuredGenerationResult> {
  const config = getGeminiConfig();
  if (!config.apiKey) {
    throw new GeminiClientError(
      "AI_NOT_CONFIGURED",
      "GEMINI_API_KEY is not configured on the server. Add it to .env.local and restart the server."
    );
  }

  const stage = options.stage ?? "primary";
  const effectiveTimeoutMs = Math.max(
    500,
    Math.floor(
      options.timeoutMs ??
        (stage === "audit" ? config.auditTimeoutMs : config.primaryTimeoutMs)
    )
  );

  const client = new GoogleGenAI({
    apiKey: config.apiKey,
    httpOptions: {
      timeout: effectiveTimeoutMs,
    },
  });

  try {
    const interaction = await runWithTimeout(
      () =>
        client.interactions.create({
          model: config.model,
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
        }),
      effectiveTimeoutMs,
      stage
    );

    const text = interaction.output_text?.trim();
    if (!text) {
      throw new GeminiClientError(
        "AI_SERVICE_ERROR",
        "Gemini returned an empty response for this request."
      );
    }

    return { text, model: config.model };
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
      const label =
        stage === "audit" ? "Semantic verification" : "Primary AI analysis";
      throw new GeminiClientError(
        "AI_TIMEOUT",
        `${label} timed out before completing. Please try again with a shorter request or retry shortly.`
      );
    }

    throw new GeminiClientError(
      "AI_SERVICE_ERROR",
      "Unable to reach the Gemini analysis service right now. Please try again shortly."
    );
  }
}
