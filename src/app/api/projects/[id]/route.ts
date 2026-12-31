import { NextResponse } from "next/server";
import type { ApiResponse } from "@/types";
import type {
  ProjectRecord,
  UpdateProjectPayload,
} from "@/features/projects/types/project";
import {
  projectIdParamSchema,
  updateProjectRequestSchema,
} from "@/lib/schemas/projects";
import { DatabaseConfigError } from "@/server/db/supabase-admin";
import {
  RequestBodyError,
  readJsonBodyWithByteLimit,
} from "@/server/validation/request-body";
import {
  WorkspaceServiceError,
  resolveWorkspaceId,
} from "@/server/security/workspace";
import {
  ProjectServiceError,
  deleteProjectRecord,
  getProjectRecord,
  updateProjectRecord,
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
        message: "Unexpected error while accessing this project.",
      },
    } satisfies ApiResponse<T>,
    { status: 500 }
  );
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = createId("prjg");
  const { id } = await context.params;
  const parsedId = projectIdParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: { code: "INVALID_INPUT", message: "Invalid project ID." },
      } satisfies ApiResponse<ProjectRecord>,
      { status: 400 }
    );
  }

  try {
    const workspaceId = await resolveWorkspaceId(request);
    if (!workspaceId) {
      return NextResponse.json(
        {
          ok: false,
          requestId,
          error: { code: "NOT_FOUND", message: "Project not found in your workspace." },
        } satisfies ApiResponse<ProjectRecord>,
        { status: 404 }
      );
    }
    const project = await getProjectRecord({
      workspaceId,
      projectId: parsedId.data,
    });
    return NextResponse.json(
      {
        ok: true,
        requestId,
        data: project,
      } satisfies ApiResponse<ProjectRecord>,
      { status: 200 }
    );
  } catch (err: unknown) {
    return mapError<ProjectRecord>(err, requestId);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = createId("prju");
  const { id } = await context.params;
  const parsedId = projectIdParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: { code: "INVALID_INPUT", message: "Invalid project ID." },
      } satisfies ApiResponse<ProjectRecord>,
      { status: 400 }
    );
  }

  let body: unknown;
  try {
    body = await readJsonBodyWithByteLimit(request, 786432);
  } catch (err: unknown) {
    if (err instanceof RequestBodyError) {
      return NextResponse.json(
        {
          ok: false,
          requestId,
          error: { code: err.code, message: err.message },
        } satisfies ApiResponse<ProjectRecord>,
        { status: err.status }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: { code: "INVALID_JSON", message: "Request body must be valid JSON." },
      } satisfies ApiResponse<ProjectRecord>,
      { status: 400 }
    );
  }

  const parsed = updateProjectRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: {
          code: "INVALID_INPUT",
          message: parsed.error.issues[0]?.message ?? "Invalid project update.",
        },
      } satisfies ApiResponse<ProjectRecord>,
      { status: 400 }
    );
  }

  try {
    const workspaceId = await resolveWorkspaceId(request);
    if (!workspaceId) {
      return NextResponse.json(
        {
          ok: false,
          requestId,
          error: { code: "NOT_FOUND", message: "Project not found in your workspace." },
        } satisfies ApiResponse<ProjectRecord>,
        { status: 404 }
      );
    }

    const updated = await updateProjectRecord({
      workspaceId,
      projectId: parsedId.data,
      patch: parsed.data as unknown as UpdateProjectPayload,
    });
    return NextResponse.json(
      {
        ok: true,
        requestId,
        data: updated,
      } satisfies ApiResponse<ProjectRecord>,
      { status: 200 }
    );
  } catch (err: unknown) {
    return mapError<ProjectRecord>(err, requestId);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = createId("prjd");
  const { id } = await context.params;
  const parsedId = projectIdParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: { code: "INVALID_INPUT", message: "Invalid project ID." },
      } satisfies ApiResponse<{ deleted: true }>,
      { status: 400 }
    );
  }

  try {
    const workspaceId = await resolveWorkspaceId(request);
    if (!workspaceId) {
      return NextResponse.json(
        {
          ok: false,
          requestId,
          error: { code: "NOT_FOUND", message: "Project not found in your workspace." },
        } satisfies ApiResponse<{ deleted: true }>,
        { status: 404 }
      );
    }

    await deleteProjectRecord({ workspaceId, projectId: parsedId.data });
    return NextResponse.json(
      { ok: true, requestId, data: { deleted: true } } satisfies ApiResponse<{
        deleted: true;
      }>,
      { status: 200 }
    );
  } catch (err: unknown) {
    return mapError<{ deleted: true }>(err, requestId);
  }
}
