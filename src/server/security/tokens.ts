import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const TOKEN_BYTES = 32; // 256 bits of cryptographic entropy

/**
 * Generates an unguessable base64url token suitable for public review links
 * or private owner-access credentials.
 */
export function generateSecureToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

/**
 * Returns the lowercase hex SHA-256 digest of a raw token.
 * Only hashes are stored in PostgreSQL.
 */
export function hashToken(rawToken: string): string {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}

/**
 * Constant-time comparison for equal-length hex digests.
 */
export function safeCompareHashes(hashA: string, hashB: string): boolean {
  const bufA = Buffer.from(hashA, "utf8");
  const bufB = Buffer.from(hashB, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

/**
 * Extracts a private owner token from request headers only (never from URL query strings).
 */
export function extractOwnerToken(request: Request): string | null {
  const custom = request.headers.get("x-briefready-owner-token")?.trim();
  if (custom) return custom;

  const auth = request.headers.get("authorization")?.trim();
  if (auth && /^bearer\s+/i.test(auth)) {
    const token = auth.replace(/^bearer\s+/i, "").trim();
    return token || null;
  }

  return null;
}
