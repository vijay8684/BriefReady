import { NextResponse } from "next/server";
import type { ApiResponse, PublicShareView } from "@/types";
import { publicTokenParamSchema } from "@/lib/schemas/share";
import { DatabaseConfigError } from "@/server/db/supabase-admin";
import {
  ShareServiceError,
  getPublicShareView,
} from "@/server/shares/share-service";
import { createId } from "@/lib/utils/id";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const requestId = createId("revget");
  const { token } = await context.params;
  const parsedToken = publicTokenParamSchema.safeParse(token);
  if (!parsedToken.success) {
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: { code: "NOT_FOUND", message: "This review link is invalid." },
      } satisfies ApiResponse<PublicShareView>,
      { status: 404 }
    );
  }

  try {
    const view = await getPublicShareView(parsedToken.data);
    return NextResponse.json(
      { ok: true, requestId, data: view } satisfies ApiResponse<PublicShareView>,
      { status: 200 }
    );
  } catch (err: unknown) {
    if (err instanceof DatabaseConfigError) {
      return NextResponse.json(
        {
          ok: false,
          requestId,
          error: { code: "DATABASE_NOT_CONFIGURED", message: err.message },
        } satisfies ApiResponse<PublicShareView>,
        { status: 503 }
      );
    }
    if (err instanceof ShareServiceError) {
      return NextResponse.json(
        {
          ok: false,
          requestId,
          error: { code: err.code, message: err.message },
        } satisfies ApiResponse<PublicShareView>,
        { status: err.status }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: {
          code: "INTERNAL_ERROR",
          message: "Unable to load this client review link.",
        },
      } satisfies ApiResponse<PublicShareView>,
      { status: 500 }
    );
  }
}
