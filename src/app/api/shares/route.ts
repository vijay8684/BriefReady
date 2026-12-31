import { NextResponse } from "next/server";
import type { ApiResponse, CreatedShareResponse } from "@/types";
import {
  buildRateLimitHeaders,
  checkScopedRateLimit,
} from "@/server/security/rate-limit";
import {
  RequestBodyError,
  readJsonBodyWithByteLimit,
} from "@/server/validation/request-body";
import { createShareRequestSchema } from "@/lib/schemas/share";
import { DatabaseConfigError } from "@/server/db/supabase-admin";
import { resolveWorkspaceId } from "@/server/security/workspace";
import { updateProjectRecord } from "@/server/projects/project-service";
import {
  ShareServiceError,
  createShareSession,
} from "@/server/shares/share-service";
import { createId } from "@/lib/utils/id";

export const runtime = "nodejs";

function resolveBaseOrigin(request: Request): string {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") ?? (host?.startsWith("localhost") || host?.startsWith("127.0.0.1") ? "http" : "https");
  if (host) return `${proto}://${host}`;
  return new URL(request.url).origin;
}

export async function POST(request: Request) {
  const requestId = createId("shrreq");

  const rateLimit = await checkScopedRateLimit(request, {
    name: "share_create",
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
          message: rateLimit.message ?? "Too many share link requests.",
        },
      } satisfies ApiResponse<CreatedShareResponse>,
      { status: rateLimit.status, headers }
    );
  }

  let body: unknown;
  try {
    body = await readJsonBodyWithByteLimit(request, 262144);
  } catch (err: unknown) {
    if (err instanceof RequestBodyError) {
      return NextResponse.json(
        {
          ok: false,
          requestId,
          error: { code: err.code, message: err.message },
        } satisfies ApiResponse<CreatedShareResponse>,
        { status: err.status, headers }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: { code: "INVALID_JSON", message: "Request body must be valid JSON." },
      } satisfies ApiResponse<CreatedShareResponse>,
      { status: 400, headers }
    );
  }

  const parsed = createShareRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: {
          code: "INVALID_INPUT",
          message: parsed.error.issues[0]?.message ?? "Invalid share creation request.",
        },
      } satisfies ApiResponse<CreatedShareResponse>,
      { status: 400, headers }
    );
  }

  try {
    let workspaceId: string | null = null;
    if (parsed.data.projectId) {
      try {
        workspaceId = await resolveWorkspaceId(request);
      } catch {
        workspaceId = null;
      }
    }

    const created = await createShareSession({
      analysis: parsed.data.analysis,
      expiresInDays: parsed.data.expiresInDays,
      baseOrigin: resolveBaseOrigin(request),
      workspaceId,
      projectId: parsed.data.projectId ?? null,
    });

    if (workspaceId && parsed.data.projectId) {
      try {
        await updateProjectRecord({
          workspaceId,
          projectId: parsed.data.projectId,
          patch: {
            shareId: created.shareId,
            sharePublicUrl: created.publicUrl,
          },
        });
      } catch {
        // Share link succeeded even if project link update failed transiently
      }
    }

    return NextResponse.json(
      {
        ok: true,
        requestId,
        data: created,
      } satisfies ApiResponse<CreatedShareResponse>,
      { status: 201, headers }
    );
  } catch (err: unknown) {
    if (err instanceof DatabaseConfigError) {
      return NextResponse.json(
        {
          ok: false,
          requestId,
          error: { code: "DATABASE_NOT_CONFIGURED", message: err.message },
        } satisfies ApiResponse<CreatedShareResponse>,
        { status: 503, headers }
      );
    }
    if (err instanceof ShareServiceError) {
      return NextResponse.json(
        {
          ok: false,
          requestId,
          error: { code: err.code, message: err.message },
        } satisfies ApiResponse<CreatedShareResponse>,
        { status: err.status, headers }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: {
          code: "INTERNAL_ERROR",
          message: "Unexpected error while creating the client review link.",
        },
      } satisfies ApiResponse<CreatedShareResponse>,
      { status: 500, headers }
    );
  }
}
