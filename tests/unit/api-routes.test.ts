import { beforeEach, describe, expect, it, vi } from "vitest";

const analyzeClientRequestMock = vi.fn();
const checkAnalyzeRateLimitMock = vi.fn();

vi.mock("@/server/analysis/analyze-request", () => ({
  analyzeClientRequest: (...args: unknown[]) => analyzeClientRequestMock(...args),
}));

vi.mock("@/server/security/rate-limit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/security/rate-limit")>();
  return {
    ...actual,
    checkAnalyzeRateLimit: (...args: unknown[]) => checkAnalyzeRateLimitMock(...args),
  };
});

import { POST } from "@/app/api/analyze/route";
import { GET as healthGET } from "@/app/api/health/route";
import { GeminiClientError } from "@/server/ai/gemini-client";

describe("API routes", () => {
  beforeEach(() => {
    analyzeClientRequestMock.mockReset();
    checkAnalyzeRateLimitMock.mockReset();
    checkAnalyzeRateLimitMock.mockResolvedValue({
      allowed: true,
      status: 200,
      limit: 5,
      remaining: 4,
      resetMs: Date.now() + 60_000,
    });
  });

  it("GET /api/health returns healthy status without leaking secrets", async () => {
    const res = await healthGET();
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.data.status).toBe("healthy");
    expect(typeof json.data.geminiConfigured).toBe("boolean");
    expect(typeof json.data.rateLimitConfigured).toBe("boolean");
    expect(json.data).not.toHaveProperty("apiKey");
    expect(json.data).not.toHaveProperty("token");
  });

  it("POST /api/analyze returns 429 with Retry-After when rate limit is exceeded", async () => {
    checkAnalyzeRateLimitMock.mockResolvedValue({
      allowed: false,
      status: 429,
      limit: 5,
      remaining: 0,
      resetMs: Date.now() + 25_000,
      retryAfterSeconds: 25,
      code: "RATE_LIMITED",
      message: "Rate limit exceeded.",
    });

    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      body: JSON.stringify({ requestText: "We need a booking website with five pages." }),
      headers: { "Content-Type": "application/json" },
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("25");
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("RATE_LIMITED");
    expect(analyzeClientRequestMock).not.toHaveBeenCalled();
  });

  it("POST /api/analyze returns 413 for oversized request body", async () => {
    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      body: JSON.stringify({ requestText: "x".repeat(70000) }),
      headers: { "Content-Type": "application/json" },
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(413);
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("PAYLOAD_TOO_LARGE");
    expect(analyzeClientRequestMock).not.toHaveBeenCalled();
  });

  it("POST /api/analyze returns 400 for invalid JSON", async () => {
    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      body: "{bad json",
      headers: { "Content-Type": "application/json" },
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("INVALID_JSON");
  });

  it("POST /api/analyze returns 400 for too-short requestText", async () => {
    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      body: JSON.stringify({ requestText: "short" }),
      headers: { "Content-Type": "application/json" },
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("INVALID_INPUT");
  });

  it("POST /api/analyze returns 504 on primary AI timeout", async () => {
    analyzeClientRequestMock.mockRejectedValue(
      new GeminiClientError("AI_TIMEOUT", "Primary AI analysis timed out.")
    );
    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      body: JSON.stringify({
        requestText: "We need a booking website with five pages and email reminders.",
      }),
      headers: { "Content-Type": "application/json" },
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(504);
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("AI_TIMEOUT");
  });

  it("POST /api/analyze returns 503 when Gemini key is missing", async () => {
    analyzeClientRequestMock.mockRejectedValue(
      new GeminiClientError("AI_NOT_CONFIGURED", "GEMINI_API_KEY is missing.")
    );
    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      body: JSON.stringify({
        requestText: "We need a booking website with five pages and email reminders.",
      }),
      headers: { "Content-Type": "application/json" },
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(503);
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("AI_NOT_CONFIGURED");
  });

  it("POST /api/analyze returns 200 with structured analysis on success", async () => {
    analyzeClientRequestMock.mockResolvedValue({
      id: "brief_1",
      projectTitle: "Demo Project",
      summary: "Summary",
      analyzedAt: "2026-12-29T00:00:00.000Z",
      modelUsed: "gemini-helium",
      originalRequest: "We need a booking website with five pages and email reminders.",
      confirmedRequirements: [],
      unclearRequirements: [],
      missingDecisions: [],
      contradictions: [],
      deliverables: [],
      clientQuestions: [],
      metadata: {
        totalAtomicRequirements: 0,
        downgradedCount: 0,
        unverifiedQuoteCount: 0,
        warnings: [],
        semanticCheckMode: "gemini",
      },
    });

    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      body: JSON.stringify({
        requestText: "We need a booking website with five pages and email reminders.",
      }),
      headers: { "Content-Type": "application/json" },
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.data.projectTitle).toBe("Demo Project");
  });
});
