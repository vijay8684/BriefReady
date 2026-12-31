import "server-only";
import { GoogleGenAI } from "@google/genai";
import {
  DEFAULT_AUDIT_TIMEOUT_MS,
  DEFAULT_GEMINI_AUDIT_MODEL,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_PRIMARY_TIMEOUT_MS,
  DEFAULT_ROUTE_BUDGET_MS,
} from "@/lib/constants";

export type GeminiErrorCategory =
  | "not_configured"
  | "timeout"
  | "rate_limit"
  | "quota"
  | "auth"
  | "bad_request"
  | "empty_response"
  | "network"
  | "server_error"
  | "unknown";

export class GeminiClientError extends Error {
  constructor(
    public readonly code:
      | "AI_NOT_CONFIGURED"
      | "AI_TIMEOUT"
      | "AI_SERVICE_ERROR",
    message: string,
    public readonly category: GeminiErrorCategory = "unknown",
    public readonly httpStatus?: number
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
  auditModel: string;
  timeoutMs: number;
  primaryTimeoutMs: number;
  auditTimeoutMs: number;
  routeBudgetMs: number;
} {
  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const auditModel =
    process.env.GEMINI_AUDIT_MODEL?.trim() || DEFAULT_GEMINI_AUDIT_MODEL;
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
    auditModel,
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
  modelOverride?: string;
}

export interface StructuredGenerationResult {
  text: string;
  model: string;
  durationMs: number;
}

function extractHttpStatus(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const record = err as Record<string, unknown>;
  const direct = record.status ?? record.statusCode ?? record.code;
  if (typeof direct === "number" && direct >= 100 && direct <= 599) {
    return direct;
  }
  const msg = err instanceof Error ? err.message : "";
  const match = msg.match(/\b(400|401|403|404|408|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : undefined;
}

function classifyError(
  err: unknown,
  httpStatus?: number
): GeminiErrorCategory {
  const message = (err instanceof Error ? err.message : String(err)).toLowerCase();

  if (
    message.includes("timeout") ||
    message.includes("aborted") ||
    message.includes("deadline") ||
    httpStatus === 408 ||
    httpStatus === 504
  ) {
    return "timeout";
  }
  if (httpStatus === 429 || message.includes("rate limit")) {
    return message.includes("quota") ? "quota" : "rate_limit";
  }
  if (message.includes("quota") || message.includes("resource_exhausted")) {
    return "quota";
  }
  if (
    httpStatus === 401 ||
    httpStatus === 403 ||
    message.includes("api key") ||
    message.includes("unauthorized")
  ) {
    return "auth";
  }
  if (httpStatus === 400 || message.includes("invalid argument")) {
    return "bad_request";
  }
  if (httpStatus !== undefined && httpStatus >= 500) {
    return "server_error";
  }
  if (
    message.includes("fetch failed") ||
    message.includes("econn") ||
    message.includes("enotfound") ||
    message.includes("network")
  ) {
    return "network";
  }
  return "unknown";
}

function logGeminiDiagnostic(entry: {
  stage: "primary" | "audit";
  model: string;
  durationMs: number;
  outcome: "ok" | "error";
  errorCategory?: GeminiErrorCategory;
  httpStatus?: number;
}) {
  // Safe structured telemetry only — never logs API keys or client text.
  const payload = {
    event: "briefready_gemini_call",
    stage: entry.stage,
    model: entry.model,
    durationMs: entry.durationMs,
    outcome: entry.outcome,
    ...(entry.errorCategory ? { errorCategory: entry.errorCategory } : {}),
    ...(entry.httpStatus !== undefined ? { httpStatus: entry.httpStatus } : {}),
  };
  if (entry.outcome === "ok") {
    console.info(JSON.stringify(payload));
  } else {
    console.warn(JSON.stringify(payload));
  }
}

function buildFriendlyErrorMessage(
  stage: "primary" | "audit",
  category: GeminiErrorCategory
): { code: "AI_TIMEOUT" | "AI_SERVICE_ERROR"; message: string } {
  const label =
    stage === "audit" ? "Semantic verification" : "Primary AI analysis";

  switch (category) {
    case "timeout":
      return {
        code: "AI_TIMEOUT",
        message: `${label} timed out before completing. Please try again with a shorter request or retry shortly.`,
      };
    case "rate_limit":
    case "quota":
      return {
        code: "AI_SERVICE_ERROR",
        message: `${label} hit the Gemini API rate limit or quota. Please wait a moment and try again.`,
      };
    case "auth":
      return {
        code: "AI_SERVICE_ERROR",
        message: `${label} failed authentication with the Gemini API. Verify GEMINI_API_KEY configuration.`,
      };
    case "bad_request":
      return {
        code: "AI_SERVICE_ERROR",
        message: `${label} was rejected by the Gemini API due to request format or model configuration.`,
      };
    default:
      return {
        code: "AI_SERVICE_ERROR",
        message: `${label} could not reach the Gemini service right now. Please try again shortly.`,
      };
  }
}

function runWithAbortableTimeout<T>(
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
          `${label} timed out before completing. Please try again with a shorter request or retry shortly.`,
          "timeout",
          504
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
 * Interactions API with real AbortSignal cancellation, zero hidden retries,
 * and safe diagnostic logging. `store: false` avoids retaining client requests.
 */
export async function generateStructuredJson(
  options: StructuredGenerationOptions
): Promise<StructuredGenerationResult> {
  const config = getGeminiConfig();
  if (!config.apiKey) {
    throw new GeminiClientError(
      "AI_NOT_CONFIGURED",
      "GEMINI_API_KEY is not configured on the server. Add it to .env.local and restart the server.",
      "not_configured",
      503
    );
  }

  const stage = options.stage ?? "primary";
  const selectedModel =
    options.modelOverride?.trim() ||
    (stage === "audit" ? config.auditModel : config.model);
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

  const startedAt = Date.now();

  try {
    const interaction = await runWithAbortableTimeout(
      (signal) =>
        client.interactions.create(
          {
            model: selectedModel,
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
          },
          {
            signal,
            timeout: effectiveTimeoutMs,
            maxRetries: 0,
          }
        ),
      effectiveTimeoutMs,
      stage
    );

    const durationMs = Date.now() - startedAt;
    const text = interaction.output_text?.trim();
    if (!text) {
      logGeminiDiagnostic({
        stage,
        model: selectedModel,
        durationMs,
        outcome: "error",
        errorCategory: "empty_response",
      });
      throw new GeminiClientError(
        "AI_SERVICE_ERROR",
        "Gemini returned an empty response for this request.",
        "empty_response"
      );
    }

    logGeminiDiagnostic({
      stage,
      model: selectedModel,
      durationMs,
      outcome: "ok",
    });

    return { text, model: selectedModel, durationMs };
  } catch (err: unknown) {
    const durationMs = Date.now() - startedAt;
    if (err instanceof GeminiClientError) {
      logGeminiDiagnostic({
        stage,
        model: selectedModel,
        durationMs,
        outcome: "error",
        errorCategory: err.category,
        httpStatus: err.httpStatus,
      });
      throw err;
    }

    const httpStatus = extractHttpStatus(err);
    const category = classifyError(err, httpStatus);
    logGeminiDiagnostic({
      stage,
      model: selectedModel,
      durationMs,
      outcome: "error",
      errorCategory: category,
      httpStatus,
    });

    const friendly = buildFriendlyErrorMessage(stage, category);
    throw new GeminiClientError(
      friendly.code,
      friendly.message,
      category,
      httpStatus
    );
  }
}
