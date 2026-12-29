import { API_ROUTES } from "@/lib/constants";
import type { ApiResponse, BriefAnalysisResult } from "@/types";

export class AnalysisApiError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly details?: string[],
    public readonly status?: number
  ) {
    super(message);
    this.name = "AnalysisApiError";
  }
}

export async function analyzeRequestApi(
  requestText: string,
  signal?: AbortSignal
): Promise<BriefAnalysisResult> {
  let response: Response;
  try {
    response = await fetch(API_ROUTES.ANALYZE, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ requestText }),
      signal,
    });
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    throw new AnalysisApiError(
      "Could not reach the BriefReady server. Check your connection and try again.",
      "NETWORK_ERROR"
    );
  }

  let payload: ApiResponse<BriefAnalysisResult>;
  try {
    payload = (await response.json()) as ApiResponse<BriefAnalysisResult>;
  } catch {
    throw new AnalysisApiError(
      "Received an unexpected response from the server.",
      "INVALID_SERVER_RESPONSE",
      undefined,
      response.status
    );
  }

  if (!response.ok || !payload.ok) {
    const errorBody = payload.ok ? undefined : payload.error;
    const details = errorBody?.details?.map((detail) => detail.message);
    throw new AnalysisApiError(
      errorBody?.message ?? "Failed to analyse the client request.",
      errorBody?.code ?? "INTERNAL_ERROR",
      details,
      response.status
    );
  }

  return payload.data;
}
