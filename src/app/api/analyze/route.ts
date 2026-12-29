import { NextResponse } from "next/server";
import type { ApiResponse, BriefAnalysisResult } from "@/types";
import { analyzeClientRequest } from "@/server/analysis/analyze-request";
import { GeminiClientError } from "@/server/ai/gemini-client";
import {
  buildRateLimitHeaders,
  checkAnalyzeRateLimit,
} from "@/server/security/rate-limit";
import {
  ValidationError,
  validateAnalyzeRequest,
} from "@/server/validation/analysis-validator";
import {
  RequestBodyError,
  readJsonBodyWithByteLimit,
} from "@/server/validation/request-body";
import { createId } from "@/lib/utils/id";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const requestId = createId("req");

  // 1. Shared IP-based rate limiting (fails safely with 503 if unconfigured in prod)
  const rateLimit = await checkAnalyzeRateLimit(request);
  const rateLimitHeaders = buildRateLimitHeaders(rateLimit);

  if (!rateLimit.allowed) {
    const payload: ApiResponse<BriefAnalysisResult> = {
      ok: false,
      requestId,
      error: {
        code: rateLimit.code ?? "RATE_LIMITED",
        message:
          rateLimit.message ?? "Too many analysis requests. Please try again shortly.",
      },
    };
    return NextResponse.json(payload, {
      status: rateLimit.status,
      headers: rateLimitHeaders,
    });
  }

  // 2. Enforce strict raw byte cap before buffering/parsing JSON
  let body: unknown;
  try {
    body = await readJsonBodyWithByteLimit(request);
  } catch (err: unknown) {
    if (err instanceof RequestBodyError) {
      const payload: ApiResponse<BriefAnalysisResult> = {
        ok: false,
        requestId,
        error: {
          code: err.code,
          message: err.message,
        },
      };
      return NextResponse.json(payload, {
        status: err.status,
        headers: rateLimitHeaders,
      });
    }

    const payload: ApiResponse<BriefAnalysisResult> = {
      ok: false,
      requestId,
      error: {
        code: "INVALID_JSON",
        message: "Request body must be valid JSON.",
      },
    };
    return NextResponse.json(payload, {
      status: 400,
      headers: rateLimitHeaders,
    });
  }

  // 3. Validate input & execute bounded analysis pipeline
  try {
    const { requestText } = validateAnalyzeRequest(body);
    const analysis = await analyzeClientRequest(requestText);

    const payload: ApiResponse<BriefAnalysisResult> = {
      ok: true,
      requestId,
      data: analysis,
    };
    return NextResponse.json(payload, {
      status: 200,
      headers: rateLimitHeaders,
    });
  } catch (err: unknown) {
    if (err instanceof ValidationError) {
      const status = err.code === "AI_RESPONSE_INVALID" ? 502 : 400;
      const payload: ApiResponse<BriefAnalysisResult> = {
        ok: false,
        requestId,
        error: {
          code: err.code,
          message: err.message,
          details: err.details,
        },
      };
      return NextResponse.json(payload, {
        status,
        headers: rateLimitHeaders,
      });
    }

    if (err instanceof GeminiClientError) {
      const status =
        err.code === "AI_NOT_CONFIGURED"
          ? 503
          : err.code === "AI_TIMEOUT"
            ? 504
            : 502;
      const payload: ApiResponse<BriefAnalysisResult> = {
        ok: false,
        requestId,
        error: {
          code: err.code,
          message: err.message,
        },
      };
      return NextResponse.json(payload, {
        status,
        headers: rateLimitHeaders,
      });
    }

    const payload: ApiResponse<BriefAnalysisResult> = {
      ok: false,
      requestId,
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred while analysing the request.",
      },
    };
    return NextResponse.json(payload, {
      status: 500,
      headers: rateLimitHeaders,
    });
  }
}
