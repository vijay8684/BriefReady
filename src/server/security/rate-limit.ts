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

const cachedLimiters = new Map<string, RateLimitEvaluator>();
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

function getSharedRateLimiter(
  scope: string,
  maxRequests: number,
  windowSeconds: number
): RateLimitEvaluator | null {
  const { url, token } = getRateLimitConfig();
  if (!url || !token) return null;

  const key = `${url}|${scope}|${maxRequests}|${windowSeconds}`;
  const existing = cachedLimiters.get(key);
  if (existing) return existing;

  const redis = new Redis({ url, token });
  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(maxRequests, `${windowSeconds} s`),
    prefix: `briefready:ratelimit:${scope}`,
    analytics: false,
  });
  cachedLimiters.set(key, limiter);
  return limiter;
}

/**
 * Shared IP-based rate limiter backed by Upstash Redis for any endpoint scope.
 * Fails closed (HTTP 503) in production/Vercel when credentials are missing or Redis errors.
 */
export async function checkScopedRateLimit(
  request: Request,
  scope: { name: string; maxRequests: number; windowSeconds: number },
  injectedLimiter?: RateLimitEvaluator | null,
  options?: { isProduction?: boolean }
): Promise<RateLimitResult> {
  const isProd = options?.isProduction ?? isProductionRuntime();
  const limiter =
    injectedLimiter !== undefined
      ? injectedLimiter
      : getSharedRateLimiter(scope.name, scope.maxRequests, scope.windowSeconds);

  if (!limiter) {
    if (isProd) {
      return {
        allowed: false,
        status: 503,
        limit: scope.maxRequests,
        remaining: 0,
        resetMs: Date.now() + scope.windowSeconds * 1000,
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
      limit: scope.maxRequests,
      remaining: scope.maxRequests,
      resetMs: Date.now() + scope.windowSeconds * 1000,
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
        message: `Rate limit exceeded. Please wait ${retryAfterSeconds} second${retryAfterSeconds === 1 ? "" : "s"} before trying again.`,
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
      limit: scope.maxRequests,
      remaining: 0,
      resetMs: Date.now() + scope.windowSeconds * 1000,
      code: "RATE_LIMIT_UNAVAILABLE",
      message:
        "Rate-limit protection is temporarily unavailable. Please try again shortly.",
    };
  }
}

export async function checkAnalyzeRateLimit(
  request: Request,
  injectedLimiter?: RateLimitEvaluator | null,
  options?: { isProduction?: boolean }
): Promise<RateLimitResult> {
  const { maxRequests, windowSeconds } = getRateLimitConfig();
  return checkScopedRateLimit(
    request,
    { name: "analyze", maxRequests, windowSeconds },
    injectedLimiter,
    options
  );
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
