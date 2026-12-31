import { NextResponse } from "next/server";
import type { ApiResponse } from "@/types";
import type {
  ProjectRecord,
  ProjectSummaryItem,
} from "@/features/projects/types/project";
import { createProjectRequestSchema } from "@/lib/schemas/projects";
import { DatabaseConfigError } from "@/server/db/supabase-admin";
import {
  buildRateLimitHeaders,
  checkScopedRateLimit,
} from "@/server/security/rate-limit";
import {
  RequestBodyError,
  readJsonBodyWithByteLimit,
} from "@/server/validation/request-body";
import {
  WorkspaceServiceError,
  attachWorkspaceCookie,
  ensureWorkspace,
  resolveWorkspaceId,
} from "@/server/security/workspace";
import {
  ProjectServiceError,
  createProjectRecord,
  listWorkspaceProjects,
} from "@/server/projects/project-service";
import { createId } from "@/lib/utils/id";

export const runtime = "nodejs";

function mapError<T>(err: unknown, requestId: string) {
  if (err instanceof DatabaseConfigError) {
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: { code: "DATABASE_NOT_CONFIGURED", message: err.message },
      } satisfies ApiResponse<T>,
      { status: 503 }
    );
  }
  if (err instanceof WorkspaceServiceError || err instanceof ProjectServiceError) {
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: { code: err.code, message: err.message },
      } satisfies ApiResponse<T>,
      { status: err.status }
    );
  }
  return NextResponse.json(
    {
      ok: false,
      requestId,
      error: {
        code: "INTERNAL_ERROR",
        message: "Unexpected error while accessing project history.",
      },
    } satisfies ApiResponse<T>,
    { status: 500 }
  );
}

export async function GET(request: Request) {
  const requestId = createId("prjl");
  try {
    const workspaceId = await resolveWorkspaceId(request);
    if (!workspaceId) {
      return NextResponse.json(
        {
          ok: true,
          requestId,
          data: [],
        } satisfies ApiResponse<ProjectSummaryItem[]>,
        { status: 200 }
      );
    }

    const items = await listWorkspaceProjects(workspaceId);
    return NextResponse.json(
      {
        ok: true,
        requestId,
        data: items,
      } satisfies ApiResponse<ProjectSummaryItem[]>,
      { status: 200 }
    );
  } catch (err: unknown) {
    return mapError<ProjectSummaryItem[]>(err, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = createId("prjc");
  const rateLimit = await checkScopedRateLimit(request, {
    name: "project_create",
    maxRequests: 20,
    windowSeconds: 60,
  });
  const rlHeaders = buildRateLimitHeaders(rateLimit);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: {
          code: rateLimit.code ?? "RATE_LIMITED",
          message: rateLimit.message ?? "Too many project creation requests.",
        },
      } satisfies ApiResponse<ProjectRecord>,
      { status: rateLimit.status, headers: rlHeaders }
    );
  }

  let body: unknown;
  try {
    body = await readJsonBodyWithByteLimit(request, 524288);
  } catch (err: unknown) {
    if (err instanceof RequestBodyError) {
      return NextResponse.json(
        {
          ok: false,
          requestId,
          error: { code: err.code, message: err.message },
        } satisfies ApiResponse<ProjectRecord>,
        { status: err.status, headers: rlHeaders }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: { code: "INVALID_JSON", message: "Request body must be valid JSON." },
      } satisfies ApiResponse<ProjectRecord>,
      { status: 400, headers: rlHeaders }
    );
  }

  const parsed = createProjectRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: {
          code: "INVALID_INPUT",
          message: parsed.error.issues[0]?.message ?? "Invalid project data.",
        },
      } satisfies ApiResponse<ProjectRecord>,
      { status: 400, headers: rlHeaders }
    );
  }

  try {
    const { workspaceId, newCookieToken } = await ensureWorkspace(request);
    const project = await createProjectRecord({
      workspaceId,
      analysis: parsed.data.analysis,
      activeStep: parsed.data.activeStep,
    });

    const response = NextResponse.json(
      {
        ok: true,
        requestId,
        data: project,
      } satisfies ApiResponse<ProjectRecord>,
      { status: 201, headers: rlHeaders }
    );
    return newCookieToken
      ? attachWorkspaceCookie(response, newCookieToken)
      : response;
  } catch (err: unknown) {
    return mapError<ProjectRecord>(err, requestId);
  }
}
