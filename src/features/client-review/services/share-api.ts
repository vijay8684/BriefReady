import type {
  ApiResponse,
  BriefAnalysisResult,
  CreatedShareResponse,
  OwnerShareStatus,
} from "@/types";

export interface StoredOwnerShare {
  shareId: string;
  publicUrl: string;
  ownerToken: string;
  createdAt: string;
  expiresAt: string;
}

const STORAGE_PREFIX = "briefready:share:";

export function saveOwnerShareToSession(
  briefId: string,
  share: StoredOwnerShare
): void {
  try {
    sessionStorage.setItem(`${STORAGE_PREFIX}${briefId}`, JSON.stringify(share));
  } catch {
    // Ignore storage quota/disabled errors
  }
}

export function loadOwnerShareFromSession(
  briefId: string
): StoredOwnerShare | null {
  try {
    const raw = sessionStorage.getItem(`${STORAGE_PREFIX}${briefId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredOwnerShare;
    if (parsed?.shareId && parsed?.ownerToken && parsed?.publicUrl) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearOwnerShareFromSession(briefId: string): void {
  try {
    sessionStorage.removeItem(`${STORAGE_PREFIX}${briefId}`);
  } catch {
    // Ignore
  }
}

export async function createShareApi(
  analysis: BriefAnalysisResult,
  expiresInDays = 7,
  projectId?: string | null
): Promise<ApiResponse<CreatedShareResponse>> {
  const body: Record<string, unknown> = { analysis, expiresInDays };
  if (projectId) body.projectId = projectId;
  const res = await fetch("/api/shares", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return (await res.json()) as ApiResponse<CreatedShareResponse>;
}

export async function fetchOwnerShareStatusApi(
  shareId: string,
  ownerToken: string | null,
  signal?: AbortSignal
): Promise<ApiResponse<OwnerShareStatus>> {
  const headers: Record<string, string> = {};
  if (ownerToken) headers["x-briefready-owner-token"] = ownerToken;
  const res = await fetch(`/api/shares/${encodeURIComponent(shareId)}`, {
    method: "GET",
    headers,
    cache: "no-store",
    signal,
  });
  return (await res.json()) as ApiResponse<OwnerShareStatus>;
}

export async function markShareResponseReviewedApi(
  shareId: string,
  ownerToken: string | null,
  eventId: string
): Promise<ApiResponse<{ reviewedAt: string }>> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (ownerToken) headers["x-briefready-owner-token"] = ownerToken;
  const res = await fetch(`/api/shares/${encodeURIComponent(shareId)}`, {
    method: "POST",
    headers,
    body: JSON.stringify({ action: "mark_reviewed", eventId }),
  });
  return (await res.json()) as ApiResponse<{ reviewedAt: string }>;
}

export async function revokeShareApi(
  shareId: string,
  ownerToken: string | null
): Promise<ApiResponse<{ revokedAt: string }>> {
  const headers: Record<string, string> = {};
  if (ownerToken) headers["x-briefready-owner-token"] = ownerToken;
  const res = await fetch(`/api/shares/${encodeURIComponent(shareId)}`, {
    method: "DELETE",
    headers,
  });
  return (await res.json()) as ApiResponse<{ revokedAt: string }>;
}
