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
  expiresInDays = 7
): Promise<ApiResponse<CreatedShareResponse>> {
  const res = await fetch("/api/shares", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ analysis, expiresInDays }),
  });
  return (await res.json()) as ApiResponse<CreatedShareResponse>;
}

export async function fetchOwnerShareStatusApi(
  shareId: string,
  ownerToken: string,
  signal?: AbortSignal
): Promise<ApiResponse<OwnerShareStatus>> {
  const res = await fetch(`/api/shares/${encodeURIComponent(shareId)}`, {
    method: "GET",
    headers: { "x-briefready-owner-token": ownerToken },
    cache: "no-store",
    signal,
  });
  return (await res.json()) as ApiResponse<OwnerShareStatus>;
}

export async function markShareResponseReviewedApi(
  shareId: string,
  ownerToken: string,
  eventId: string
): Promise<ApiResponse<{ reviewedAt: string }>> {
  const res = await fetch(`/api/shares/${encodeURIComponent(shareId)}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-briefready-owner-token": ownerToken,
    },
    body: JSON.stringify({ action: "mark_reviewed", eventId }),
  });
  return (await res.json()) as ApiResponse<{ reviewedAt: string }>;
}

export async function revokeShareApi(
  shareId: string,
  ownerToken: string
): Promise<ApiResponse<{ revokedAt: string }>> {
  const res = await fetch(`/api/shares/${encodeURIComponent(shareId)}`, {
    method: "DELETE",
    headers: { "x-briefready-owner-token": ownerToken },
  });
  return (await res.json()) as ApiResponse<{ revokedAt: string }>;
}
