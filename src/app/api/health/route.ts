import { NextResponse } from "next/server";
import { getGeminiConfig, isGeminiConfigured } from "@/server/ai/gemini-client";
import type { ApiResponse } from "@/types";
import { createId } from "@/lib/utils/id";

export const runtime = "nodejs";

interface HealthData {
  status: "healthy";
  service: "briefready";
  timestamp: string;
  geminiConfigured: boolean;
  model: string;
}

export async function GET() {
  const { model } = getGeminiConfig();
  const payload: ApiResponse<HealthData> = {
    ok: true,
    requestId: createId("hlth"),
    data: {
      status: "healthy",
      service: "briefready",
      timestamp: new Date().toISOString(),
      geminiConfigured: isGeminiConfigured(),
      model,
    },
  };

  return NextResponse.json(payload, { status: 200 });
}
