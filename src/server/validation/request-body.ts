import "server-only";
import { REQUEST_LIMITS } from "@/lib/constants";

export class RequestBodyError extends Error {
  constructor(
    public readonly code: "PAYLOAD_TOO_LARGE" | "INVALID_JSON",
    public readonly status: 413 | 400,
    message: string
  ) {
    super(message);
    this.name = "RequestBodyError";
  }
}

/**
 * Reads and parses a JSON request body while strictly enforcing a raw byte cap
 * before buffering/parsing the entire payload. Protects against oversized JSON
 * requests even when `Content-Length` is omitted or spoofed.
 */
export async function readJsonBodyWithByteLimit(
  request: Request,
  maxBytes: number = REQUEST_LIMITS.MAX_BODY_BYTES
): Promise<unknown> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw new RequestBodyError(
        "PAYLOAD_TOO_LARGE",
        413,
        `Request body exceeds the maximum allowed size of ${Math.round(maxBytes / 1024)} KB.`
      );
    }
  }

  let rawText: string;

  if (request.body && typeof request.body.getReader === "function") {
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;

        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel("Request body too large").catch(() => undefined);
          throw new RequestBodyError(
            "PAYLOAD_TOO_LARGE",
            413,
            `Request body exceeds the maximum allowed size of ${Math.round(maxBytes / 1024)} KB.`
          );
        }
        chunks.push(value);
      }
    } catch (err) {
      if (err instanceof RequestBodyError) {
        throw err;
      }
      throw new RequestBodyError(
        "INVALID_JSON",
        400,
        "Could not read the request body."
      );
    }

    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    rawText = new TextDecoder("utf-8", { fatal: false }).decode(merged);
  } else {
    rawText = await request.text();
    const actualBytes = new TextEncoder().encode(rawText).byteLength;
    if (actualBytes > maxBytes) {
      throw new RequestBodyError(
        "PAYLOAD_TOO_LARGE",
        413,
        `Request body exceeds the maximum allowed size of ${Math.round(maxBytes / 1024)} KB.`
      );
    }
  }

  if (!rawText.trim()) {
    throw new RequestBodyError(
      "INVALID_JSON",
      400,
      "Request body must be valid JSON."
    );
  }

  try {
    return JSON.parse(rawText);
  } catch {
    throw new RequestBodyError(
      "INVALID_JSON",
      400,
      "Request body must be valid JSON."
    );
  }
}
