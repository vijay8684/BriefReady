import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { NextResponse } from "next/server";
import { generateSecureToken, hashToken } from "@/server/security/tokens";
import { getSupabaseAdminClient } from "@/server/db/supabase-admin";

export const WORKSPACE_COOKIE_NAME = "br_ws";
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 180; // 180 days

export class WorkspaceServiceError extends Error {
  constructor(
    public readonly code: "DATABASE_ERROR" | "MIGRATION_REQUIRED",
    public readonly status: 500 | 503,
    message: string
  ) {
    super(message);
    this.name = "WorkspaceServiceError";
  }
}

export function extractWorkspaceTokenFromRequest(request: Request): string | null {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === WORKSPACE_COOKIE_NAME) {
      const value = rest.join("=").trim();
      return value ? decodeURIComponent(value) : null;
    }
  }
  return null;
}

export function attachWorkspaceCookie<T>(
  response: NextResponse<T>,
  rawToken: string
): NextResponse<T> {
  response.cookies.set(WORKSPACE_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: COOKIE_MAX_AGE_SECONDS,
  });
  return response;
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /brief_workspaces|brief_projects|schema cache|does not exist/i.test(
      error.message ?? ""
    )
  );
}

/**
 * Looks up an existing anonymous workspace by SHA-256 hash of its HttpOnly cookie.
 * Does NOT create one if missing.
 */
export async function resolveWorkspaceId(
  request: Request,
  client?: SupabaseClient
): Promise<string | null> {
  const rawToken = extractWorkspaceTokenFromRequest(request);
  if (!rawToken) return null;

  const db = client ?? getSupabaseAdminClient();
  const tokenHash = hashToken(rawToken);
  const { data, error } = await db
    .from("brief_workspaces")
    .select("id")
    .eq("token_hash", tokenHash)
    .maybeSingle<{ id: string }>();

  if (error) {
    if (isMissingTableError(error)) {
      throw new WorkspaceServiceError(
        "MIGRATION_REQUIRED",
        503,
        "Project History tables are not created yet. Run supabase/migrations/20261231010000_create_brief_projects.sql in your Supabase SQL Editor."
      );
    }
    throw new WorkspaceServiceError(
      "DATABASE_ERROR",
      500,
      "Unable to verify workspace identity."
    );
  }

  return data?.id ?? null;
}

/**
 * Resolves the caller's workspace or creates a fresh anonymous workspace with a
 * high-entropy cookie token (only its SHA-256 hash is persisted).
 */
export async function ensureWorkspace(
  request: Request,
  client?: SupabaseClient
): Promise<{ workspaceId: string; newCookieToken: string | null }> {
  const db = client ?? getSupabaseAdminClient();
  const existingId = await resolveWorkspaceId(request, db);
  if (existingId) {
    return { workspaceId: existingId, newCookieToken: null };
  }

  const rawToken = generateSecureToken();
  const tokenHash = hashToken(rawToken);
  const { data, error } = await db
    .from("brief_workspaces")
    .insert({ token_hash: tokenHash })
    .select("id")
    .single<{ id: string }>();

  if (error || !data) {
    if (isMissingTableError(error)) {
      throw new WorkspaceServiceError(
        "MIGRATION_REQUIRED",
        503,
        "Project History tables are not created yet. Run supabase/migrations/20261231010000_create_brief_projects.sql in your Supabase SQL Editor."
      );
    }
    throw new WorkspaceServiceError(
      "DATABASE_ERROR",
      500,
      "Unable to initialize workspace history."
    );
  }

  return { workspaceId: data.id, newCookieToken: rawToken };
}
