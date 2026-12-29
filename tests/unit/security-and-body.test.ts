import { describe, expect, it, vi } from "vitest";
import {
  buildRateLimitHeaders,
  checkAnalyzeRateLimit,
  extractClientIp,
} from "@/server/security/rate-limit";
import {
  RequestBodyError,
  readJsonBodyWithByteLimit,
} from "@/server/validation/request-body";

describe("rate-limit", () => {
  it("extracts client IP from x-real-ip first, then x-forwarded-for", () => {
    const r1 = new Request("http://localhost/api/analyze", {
      headers: {
        "x-real-ip": "203.0.113.10",
        "x-forwarded-for": "198.51.100.1, 10.0.0.1",
      },
    });
    expect(extractClientIp(r1)).toBe("203.0.113.10");

    const r2 = new Request("http://localhost/api/analyze", {
      headers: { "x-forwarded-for": "198.51.100.7, 10.0.0.2" },
    });
    expect(extractClientIp(r2)).toBe("198.51.100.7");

    const r3 = new Request("http://localhost/api/analyze");
    expect(extractClientIp(r3)).toBe("unknown");
  });

  it("fails closed with 503 in production when Upstash credentials are missing", async () => {
    const req = new Request("http://localhost/api/analyze", {
      headers: { "x-real-ip": "203.0.113.10" },
    });
    const res = await checkAnalyzeRateLimit(req, null, { isProduction: true });

    expect(res.allowed).toBe(false);
    expect(res.status).toBe(503);
    expect(res.code).toBe("RATE_LIMIT_UNAVAILABLE");
  });

  it("returns 429 with Retry-After header when limit is exceeded", async () => {
    const resetMs = Date.now() + 30_000;
    const mockLimiter = {
      limit: vi.fn().mockResolvedValue({
        success: false,
        limit: 5,
        remaining: 0,
        reset: resetMs,
      }),
    };
    const req = new Request("http://localhost/api/analyze", {
      headers: { "x-real-ip": "203.0.113.42" },
    });

    const res = await checkAnalyzeRateLimit(req, mockLimiter, { isProduction: true });
    expect(res.allowed).toBe(false);
    expect(res.status).toBe(429);
    expect(res.code).toBe("RATE_LIMITED");
    expect(res.retryAfterSeconds).toBeGreaterThanOrEqual(1);

    const headers = buildRateLimitHeaders(res) as Record<string, string>;
    expect(headers["Retry-After"]).toBe(String(res.retryAfterSeconds));
    expect(headers["X-RateLimit-Limit"]).toBe("5");
    expect(headers["X-RateLimit-Remaining"]).toBe("0");
  });

  it("fails closed with 503 when shared Redis store throws", async () => {
    const brokenLimiter = {
      limit: vi.fn().mockRejectedValue(new Error("redis connection error")),
    };
    const req = new Request("http://localhost/api/analyze", {
      headers: { "x-real-ip": "203.0.113.5" },
    });

    const res = await checkAnalyzeRateLimit(req, brokenLimiter, { isProduction: true });
    expect(res.allowed).toBe(false);
    expect(res.status).toBe(503);
    expect(res.code).toBe("RATE_LIMIT_UNAVAILABLE");
  });

  it("allows request in non-production when Upstash is not configured", async () => {
    const req = new Request("http://localhost/api/analyze");
    const res = await checkAnalyzeRateLimit(req, null, { isProduction: false });
    expect(res.allowed).toBe(true);
    expect(res.skipped).toBe(true);
  });
});

describe("readJsonBodyWithByteLimit", () => {
  it("parses valid JSON under the byte limit", async () => {
    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      body: JSON.stringify({ requestText: "Build a booking website for our clinic." }),
      headers: { "Content-Type": "application/json" },
    });
    const parsed = (await readJsonBodyWithByteLimit(req, 1024)) as {
      requestText: string;
    };
    expect(parsed.requestText).toContain("booking website");
  });

  it("rejects immediately when Content-Length exceeds limit", async () => {
    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      body: JSON.stringify({ requestText: "short" }),
      headers: {
        "Content-Type": "application/json",
        "Content-Length": "999999",
      },
    });
    await expect(readJsonBodyWithByteLimit(req, 1024)).rejects.toMatchObject({
      code: "PAYLOAD_TOO_LARGE",
      status: 413,
    });
  });

  it("rejects oversized streamed body even when Content-Length is omitted", async () => {
    const bigPayload = JSON.stringify({ requestText: "x".repeat(4000) });
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const bytes = new TextEncoder().encode(bigPayload);
        controller.enqueue(bytes.slice(0, 1500));
        controller.enqueue(bytes.slice(1500));
        controller.close();
      },
    });
    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      body: stream,
      // @ts-expect-error duplex required by Node undici for streamed request bodies
      duplex: "half",
    });

    await expect(readJsonBodyWithByteLimit(req, 1024)).rejects.toBeInstanceOf(
      RequestBodyError
    );
  });

  it("rejects invalid JSON syntax with 400 INVALID_JSON", async () => {
    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      body: "{not valid json",
      headers: { "Content-Type": "application/json" },
    });
    await expect(readJsonBodyWithByteLimit(req, 1024)).rejects.toMatchObject({
      code: "INVALID_JSON",
      status: 400,
    });
  });
});
