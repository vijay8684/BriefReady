import { NextResponse } from "next/server";
import type { ApiResponse } from "@/types";
import {
  publicTokenParamSchema,
  submitClientResponseSchema,
} from "@/lib/schemas/share";
import {
  buildRateLimitHeaders,
  checkScopedRateLimit,
} from "@/server/security/rate-limit";
import {
  RequestBodyError,
  readJsonBodyWithByteLimit,
} from "@/server/validation/request-body";
import { DatabaseConfigError } from "@/server/db/supabase-admin";
import {
  ShareServiceError,
  submitClientResponse,
} from "@/server/shares/share-service";
import { createId } from "@/lib/utils/id";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const requestId = createId("revsub");

  const rateLimit = await checkScopedRateLimit(request, {
    name: "review_submit",
    maxRequests: 10,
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
          message: rateLimit.message ?? "Too many submissions. Please wait briefly.",
        },
      } satisfies ApiResponse<{ eventId: string; submittedAt: string }>,
      { status: rateLimit.status, headers }
    );
  }

  const { token } = await context.params;
  const parsedToken = publicTokenParamSchema.safeParse(token);
  if (!parsedToken.success) {
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: { code: "NOT_FOUND", message: "This review link is invalid." },
      } satisfies ApiResponse<{ eventId: string; submittedAt: string }>,
      { status: 404, headers }
    );
  }

  let body: unknown;
  try {
    body = await readJsonBodyWithByteLimit(request, 65536);
  } catch (err: unknown) {
    if (err instanceof RequestBodyError) {
      return NextResponse.json(
        {
          ok: false,
          requestId,
          error: { code: err.code, message: err.message },
        } satisfies ApiResponse<{ eventId: string; submittedAt: string }>,
        { status: err.status, headers }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: { code: "INVALID_JSON", message: "Request body must be valid JSON." },
      } satisfies ApiResponse<{ eventId: string; submittedAt: string }>,
      { status: 400, headers }
    );
  }

  const parsedBody = submitClientResponseSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: {
          code: "INVALID_INPUT",
          message:
            parsedBody.error.issues[0]?.message ??
            "Please provide at least one valid clarification response.",
        },
      } satisfies ApiResponse<{ eventId: string; submittedAt: string }>,
      { status: 400, headers }
    );
  }

  try {
    const result = await submitClientResponse({
      publicToken: parsedToken.data,
      response: parsedBody.data,
    });
    return NextResponse.json(
      {
        ok: true,
        requestId,
        data: result,
      } satisfies ApiResponse<{ eventId: string; submittedAt: string }>,
      { status: 201, headers }
    );
  } catch (err: unknown) {
    if (err instanceof DatabaseConfigError) {
      return NextResponse.json(
        {
          ok: false,
          requestId,
          error: { code: "DATABASE_NOT_CONFIGURED", message: err.message },
        } satisfies ApiResponse<{ eventId: string; submittedAt: string }>,
        { status: 503, headers }
      );
    }
    if (err instanceof ShareServiceError) {
      return NextResponse.json(
        {
          ok: false,
          requestId,
          error: { code: err.code, message: err.message },
        } satisfies ApiResponse<{ eventId: string; submittedAt: string }>,
        { status: err.status, headers }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: {
          code: "INTERNAL_ERROR",
          message: "Unable to save your responses right now.",
        },
      } satisfies ApiResponse<{ eventId: string; submittedAt: string }>,
      { status: 500, headers }
    );
  }
}
