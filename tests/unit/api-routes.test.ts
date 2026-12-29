import { beforeEach, describe, expect, it, vi } from "vitest";

const analyzeClientRequestMock = vi.fn();

vi.mock("@/server/analysis/analyze-request", () => ({
  analyzeClientRequest: (...args: unknown[]) => analyzeClientRequestMock(...args),
}));

import { POST } from "@/app/api/analyze/route";
import { GET as healthGET } from "@/app/api/health/route";
import { GeminiClientError } from "@/server/ai/gemini-client";

describe("API routes", () => {
  beforeEach(() => {
    analyzeClientRequestMock.mockReset();
  });

  it("GET /api/health returns healthy status without leaking API key", async () => {
    const res = await healthGET();
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.data.status).toBe("healthy");
    expect(typeof json.data.geminiConfigured).toBe("boolean");
    expect(json.data).not.toHaveProperty("apiKey");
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
