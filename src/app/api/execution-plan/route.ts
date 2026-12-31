import { NextResponse } from "next/server";
import type { ApiResponse } from "@/types";
import type { ProjectExecutionPlan } from "@/features/execution-plan/types/plan";
import {
  buildRateLimitHeaders,
  checkScopedRateLimit,
} from "@/server/security/rate-limit";
import {
  RequestBodyError,
  readJsonBodyWithByteLimit,
} from "@/server/validation/request-body";
import { generateExecutionPlanRequestSchema } from "@/lib/schemas/execution-plan";
import { generateProjectExecutionPlan } from "@/server/execution-plan/generate-plan";
import { GeminiClientError } from "@/server/ai/gemini-client";
import { ValidationError } from "@/server/validation/analysis-validator";
import { createId } from "@/lib/utils/id";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const requestId = createId("planreq");

  const rateLimit = await checkScopedRateLimit(request, {
    name: "execution_plan",
    maxRequests: 6,
    windowSeconds: 60,
  });
  const headers = buildRateLimitHeaders(rateLimit);

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: {
          code: rateLimit.code ?? "RATE_LIMITED",
          message: rateLimit.message ?? "Too many plan requests. Please wait briefly.",
        },
      } satisfies ApiResponse<ProjectExecutionPlan>,
      { status: rateLimit.status, headers }
    );
  }

  let body: unknown;
  try {
    body = await readJsonBodyWithByteLimit(request, 196608);
  } catch (err: unknown) {
    if (err instanceof RequestBodyError) {
      return NextResponse.json(
        {
          ok: false,
          requestId,
          error: { code: err.code, message: err.message },
        } satisfies ApiResponse<ProjectExecutionPlan>,
        { status: err.status, headers }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: { code: "INVALID_JSON", message: "Request body must be valid JSON." },
      } satisfies ApiResponse<ProjectExecutionPlan>,
      { status: 400, headers }
    );
  }

  const parsed = generateExecutionPlanRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: {
          code: "INVALID_INPUT",
          message:
            parsed.error.issues[0]?.message ?? "Invalid execution plan request.",
        },
      } satisfies ApiResponse<ProjectExecutionPlan>,
      { status: 400, headers }
    );
  }

  try {
    const plan = await generateProjectExecutionPlan(parsed.data);
    return NextResponse.json(
      {
        ok: true,
        requestId,
        data: plan,
      } satisfies ApiResponse<ProjectExecutionPlan>,
      { status: 200, headers }
    );
  } catch (err: unknown) {
    if (err instanceof ValidationError) {
      return NextResponse.json(
        {
          ok: false,
          requestId,
          error: { code: err.code, message: err.message, details: err.details },
        } satisfies ApiResponse<ProjectExecutionPlan>,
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
        } satisfies ApiResponse<ProjectExecutionPlan>,
        { status, headers }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: {
          code: "INTERNAL_ERROR",
          message: "Unexpected error while generating the execution plan.",
        },
      } satisfies ApiResponse<ProjectExecutionPlan>,
      { status: 500, headers }
    );
  }
}
