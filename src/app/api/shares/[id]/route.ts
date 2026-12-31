import { NextResponse } from "next/server";
import type { ApiResponse, OwnerShareStatus } from "@/types";
import {
  ownerShareActionSchema,
  shareIdParamSchema,
} from "@/lib/schemas/share";
import { DatabaseConfigError } from "@/server/db/supabase-admin";
import { extractOwnerToken } from "@/server/security/tokens";
import { resolveWorkspaceId } from "@/server/security/workspace";
import {
  RequestBodyError,
  readJsonBodyWithByteLimit,
} from "@/server/validation/request-body";
import {
  ShareServiceError,
  getOwnerShareStatus,
  markResponseReviewed,
  revokeShareSession,
} from "@/server/shares/share-service";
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
  if (err instanceof ShareServiceError) {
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
        message: "Unexpected error while accessing this review link.",
      },
    } satisfies ApiResponse<T>,
    { status: 500 }
  );
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = createId("shrst");
  const { id } = await context.params;
  const parsedId = shareIdParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: { code: "INVALID_INPUT", message: "Invalid share ID." },
      } satisfies ApiResponse<OwnerShareStatus>,
      { status: 400 }
    );
  }

  try {
    const ownerToken = extractOwnerToken(request);
    let workspaceId: string | null = null;
    if (!ownerToken) {
      try {
        workspaceId = await resolveWorkspaceId(request);
      } catch {
        workspaceId = null;
      }
    }
    const status = await getOwnerShareStatus({
      shareId: parsedId.data,
      ownerToken,
      workspaceId,
    });
    return NextResponse.json(
      {
        ok: true,
        requestId,
        data: status,
      } satisfies ApiResponse<OwnerShareStatus>,
      { status: 200 }
    );
  } catch (err: unknown) {
    return mapError<OwnerShareStatus>(err, requestId);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = createId("shract");
  const { id } = await context.params;
  const parsedId = shareIdParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: { code: "INVALID_INPUT", message: "Invalid share ID." },
      } satisfies ApiResponse<{ reviewedAt: string }>,
      { status: 400 }
    );
  }

  let body: unknown;
  try {
    body = await readJsonBodyWithByteLimit(request, 8192);
  } catch (err: unknown) {
    if (err instanceof RequestBodyError) {
      return NextResponse.json(
        {
          ok: false,
          requestId,
          error: { code: err.code, message: err.message },
        } satisfies ApiResponse<{ reviewedAt: string }>,
        { status: err.status }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: { code: "INVALID_JSON", message: "Request body must be valid JSON." },
      } satisfies ApiResponse<{ reviewedAt: string }>,
      { status: 400 }
    );
  }

  const parsedBody = ownerShareActionSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: {
          code: "INVALID_INPUT",
          message: parsedBody.error.issues[0]?.message ?? "Invalid owner action.",
        },
      } satisfies ApiResponse<{ reviewedAt: string }>,
      { status: 400 }
    );
  }

  try {
    const ownerToken = extractOwnerToken(request);
    let workspaceId: string | null = null;
    if (!ownerToken) {
      try {
        workspaceId = await resolveWorkspaceId(request);
      } catch {
        workspaceId = null;
      }
    }
    const result = await markResponseReviewed({
      shareId: parsedId.data,
      ownerToken,
      eventId: parsedBody.data.eventId,
      workspaceId,
    });
    return NextResponse.json(
      { ok: true, requestId, data: result } satisfies ApiResponse<{ reviewedAt: string }>,
      { status: 200 }
    );
  } catch (err: unknown) {
    return mapError<{ reviewedAt: string }>(err, requestId);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = createId("shrrev");
  const { id } = await context.params;
  const parsedId = shareIdParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: { code: "INVALID_INPUT", message: "Invalid share ID." },
      } satisfies ApiResponse<{ revokedAt: string }>,
      { status: 400 }
    );
  }

  try {
    const ownerToken = extractOwnerToken(request);
    let workspaceId: string | null = null;
    if (!ownerToken) {
      try {
        workspaceId = await resolveWorkspaceId(request);
      } catch {
        workspaceId = null;
      }
    }
    const result = await revokeShareSession({
      shareId: parsedId.data,
      ownerToken,
      workspaceId,
    });
    return NextResponse.json(
      { ok: true, requestId, data: result } satisfies ApiResponse<{ revokedAt: string }>,
      { status: 200 }
    );
  } catch (err: unknown) {
    return mapError<{ revokedAt: string }>(err, requestId);
  }
}
