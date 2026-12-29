import { NextResponse } from "next/server";
import type { ApiResponse, BriefAnalysisResult } from "@/types";
import { analyzeClientRequest } from "@/server/analysis/analyze-request";
import { GeminiClientError } from "@/server/ai/gemini-client";
import {
  ValidationError,
  validateAnalyzeRequest,
} from "@/server/validation/analysis-validator";
import { createId } from "@/lib/utils/id";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const requestId = createId("req");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    const payload: ApiResponse<BriefAnalysisResult> = {
      ok: false,
      requestId,
      error: {
        code: "INVALID_JSON",
        message: "Request body must be valid JSON.",
      },
    };
    return NextResponse.json(payload, { status: 400 });
  }

  try {
    const { requestText } = validateAnalyzeRequest(body);
    const analysis = await analyzeClientRequest(requestText);

    const payload: ApiResponse<BriefAnalysisResult> = {
      ok: true,
      requestId,
      data: analysis,
    };
    return NextResponse.json(payload, { status: 200 });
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
      return NextResponse.json(payload, { status });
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
      return NextResponse.json(payload, { status });
    }

    const payload: ApiResponse<BriefAnalysisResult> = {
      ok: false,
      requestId,
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred while analysing the request.",
      },
    };
    return NextResponse.json(payload, { status: 500 });
  }
}
