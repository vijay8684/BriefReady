import { NextResponse } from "next/server";
import type { ApiResponse, ProjectEstimate } from "@/types";
import {
  buildRateLimitHeaders,
  checkScopedRateLimit,
} from "@/server/security/rate-limit";
import {
  RequestBodyError,
  readJsonBodyWithByteLimit,
} from "@/server/validation/request-body";
import { generateEstimateRequestSchema } from "@/lib/schemas/estimate";
import {
  InsufficientScopeError,
  generatePreliminaryEstimate,
} from "@/server/estimation/generate-estimate";
import { GeminiClientError } from "@/server/ai/gemini-client";
import { ValidationError } from "@/server/validation/analysis-validator";
import { createId } from "@/lib/utils/id";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const requestId = createId("estreq");

  const rateLimit = await checkScopedRateLimit(request, {
    name: "estimate",
    maxRequests: 6,
    windowSeconds: 60,
  });
  const headers = buildRateLimitHeaders(rateLimit);

  if (!rateLimit.allowed) {
    const payload: ApiResponse<ProjectEstimate> = {
      ok: false,
      requestId,
      error: {
        code: rateLimit.code ?? "RATE_LIMITED",
        message: rateLimit.message ?? "Too many estimate requests. Please wait briefly.",
      },
    };
    return NextResponse.json(payload, { status: rateLimit.status, headers });
  }

  let body: unknown;
  try {
    body = await readJsonBodyWithByteLimit(request, 131072);
  } catch (err: unknown) {
    if (err instanceof RequestBodyError) {
      return NextResponse.json(
        {
          ok: false,
          requestId,
          error: { code: err.code, message: err.message },
        } satisfies ApiResponse<ProjectEstimate>,
        { status: err.status, headers }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: { code: "INVALID_JSON", message: "Request body must be valid JSON." },
      } satisfies ApiResponse<ProjectEstimate>,
      { status: 400, headers }
    );
  }

  const parsed = generateEstimateRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: {
          code: "INVALID_INPUT",
          message: parsed.error.issues[0]?.message ?? "Invalid estimate request payload.",
          details: parsed.error.issues.slice(0, 6).map((i) => ({
            field: i.path.join("."),
            message: i.message,
          })),
        },
      } satisfies ApiResponse<ProjectEstimate>,
      { status: 400, headers }
    );
  }

  try {
    const estimate = await generatePreliminaryEstimate(parsed.data);
    return NextResponse.json(
      { ok: true, requestId, data: estimate } satisfies ApiResponse<ProjectEstimate>,
      { status: 200, headers }
    );
  } catch (err: unknown) {
    if (err instanceof InsufficientScopeError) {
      return NextResponse.json(
        {
          ok: false,
          requestId,
          error: { code: "INSUFFICIENT_SCOPE", message: err.message },
        } satisfies ApiResponse<ProjectEstimate>,
        { status: 400, headers }
      );
    }
    if (err instanceof ValidationError) {
      return NextResponse.json(
        {
          ok: false,
          requestId,
          error: { code: err.code, message: err.message, details: err.details },
        } satisfies ApiResponse<ProjectEstimate>,
        { status: err.code === "AI_RESPONSE_INVALID" ? 502 : 400, headers }
      );
    }
    if (err instanceof GeminiClientError) {
      const status =
        err.code === "AI_NOT_CONFIGURED"
          ? 503
          : err.code === "AI_TIMEOUT"
            ? 504
            : 502;
      return NextResponse.json(
        {
          ok: false,
          requestId,
          error: { code: err.code, message: err.message },
        } satisfies ApiResponse<ProjectEstimate>,
        { status, headers }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: {
          code: "INTERNAL_ERROR",
          message: "An unexpected error occurred while generating the estimate.",
        },
      } satisfies ApiResponse<ProjectEstimate>,
      { status: 500, headers }
    );
  }
}
