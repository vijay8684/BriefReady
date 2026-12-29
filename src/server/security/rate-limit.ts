import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { RATE_LIMIT_DEFAULTS } from "@/lib/constants";

export interface RateLimitResult {
  allowed: boolean;
  status: 200 | 429 | 503;
  limit: number;
  remaining: number;
  resetMs: number;
  retryAfterSeconds?: number;
  code?: "RATE_LIMITED" | "RATE_LIMIT_UNAVAILABLE";
  message?: string;
  skipped?: boolean;
}

export interface RateLimitEvaluator {
  limit: (identifier: string) => Promise<{
    success: boolean;
    limit: number;
    remaining: number;
    reset: number;
  }>;
}

let cachedLimiter: RateLimitEvaluator | null = null;
let cachedConfigKey = "";
let devWarningEmitted = false;

export function isRateLimitConfigured(): boolean {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL?.trim() &&
      process.env.UPSTASH_REDIS_REST_TOKEN?.trim()
  );
}

export function isProductionRuntime(): boolean {
  return (
    process.env.NODE_ENV === "production" ||
    Boolean(process.env.VERCEL_ENV?.trim())
  );
}

export function getRateLimitConfig(): {
  url: string;
  token: string;
  maxRequests: number;
  windowSeconds: number;
} {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim() ?? "";
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ?? "";
  const parsedMax = Number(process.env.ANALYZE_RATE_LIMIT_MAX);
  const maxRequests =
    Number.isFinite(parsedMax) && parsedMax >= 1 && parsedMax <= 100
      ? Math.floor(parsedMax)
      : RATE_LIMIT_DEFAULTS.MAX_REQUESTS;
  const parsedWindow = Number(process.env.ANALYZE_RATE_LIMIT_WINDOW_SECONDS);
  const windowSeconds =
    Number.isFinite(parsedWindow) && parsedWindow >= 10 && parsedWindow <= 3600
      ? Math.floor(parsedWindow)
      : RATE_LIMIT_DEFAULTS.WINDOW_SECONDS;

  return { url, token, maxRequests, windowSeconds };
}

/**
 * Extracts a client IP identifier safely from standard proxy headers.
 * Vercel sets `x-real-ip` and `x-forwarded-for`.
 */
export function extractClientIp(request: Request): string {
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  return "unknown";
}

function getSharedRateLimiter(): RateLimitEvaluator | null {
  const { url, token, maxRequests, windowSeconds } = getRateLimitConfig();
  if (!url || !token) return null;

  const key = `${url}|${maxRequests}|${windowSeconds}`;
  if (cachedLimiter && cachedConfigKey === key) {
    return cachedLimiter;
  }

  const redis = new Redis({ url, token });
  cachedLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(maxRequests, `${windowSeconds} s`),
    prefix: "briefready:ratelimit:analyze",
    analytics: false,
  });
  cachedConfigKey = key;
  return cachedLimiter;
}

/**
 * Shared IP-based rate limiter backed by Upstash Redis.
 *
 * Production safety: fails closed (HTTP 503) when Upstash credentials are
 * missing or the store errors in production/Vercel runtimes. Never relies on
 * an in-memory Map as production protection.
 */
export async function checkAnalyzeRateLimit(
  request: Request,
  injectedLimiter?: RateLimitEvaluator | null,
  options?: { isProduction?: boolean }
): Promise<RateLimitResult> {
  const { maxRequests, windowSeconds } = getRateLimitConfig();
  const isProd = options?.isProduction ?? isProductionRuntime();
  const limiter =
    injectedLimiter !== undefined ? injectedLimiter : getSharedRateLimiter();

  if (!limiter) {
    if (isProd) {
      return {
        allowed: false,
        status: 503,
        limit: maxRequests,
        remaining: 0,
        resetMs: Date.now() + windowSeconds * 1000,
        code: "RATE_LIMIT_UNAVAILABLE",
        message:
          "Rate limiting is not configured on this production deployment. Please contact the administrator.",
      };
    }

    if (!devWarningEmitted && process.env.NODE_ENV !== "test") {
      devWarningEmitted = true;
      console.warn(
        "[BriefReady] UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN not set; skipping shared rate limit in non-production environment."
      );
    }

    return {
      allowed: true,
      status: 200,
      limit: maxRequests,
      remaining: maxRequests,
      resetMs: Date.now() + windowSeconds * 1000,
      skipped: true,
    };
  }

  const ip = extractClientIp(request);

  try {
    const result = await limiter.limit(`ip:${ip}`);
    if (!result.success) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((result.reset - Date.now()) / 1000)
      );
      return {
        allowed: false,
        status: 429,
        limit: result.limit,
        remaining: Math.max(0, result.remaining),
        resetMs: result.reset,
        retryAfterSeconds,
        code: "RATE_LIMITED",
        message: `Rate limit exceeded. Please wait ${retryAfterSeconds} second${retryAfterSeconds === 1 ? "" : "s"} before analysing another request.`,
      };
    }

    return {
      allowed: true,
      status: 200,
      limit: result.limit,
      remaining: Math.max(0, result.remaining),
      resetMs: result.reset,
    };
  } catch {
    return {
      allowed: false,
      status: 503,
      limit: maxRequests,
      remaining: 0,
      resetMs: Date.now() + windowSeconds * 1000,
      code: "RATE_LIMIT_UNAVAILABLE",
      message:
        "Rate-limit protection is temporarily unavailable. Please try again shortly.",
    };
  }
}

export function buildRateLimitHeaders(result: RateLimitResult): HeadersInit {
  if (result.skipped) {
    return {};
  }
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(Math.ceil(result.resetMs / 1000)),
  };
  if (result.retryAfterSeconds !== undefined) {
    headers["Retry-After"] = String(result.retryAfterSeconds);
  }
  return headers;
}
