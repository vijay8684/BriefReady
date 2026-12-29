import { describe, expect, it, vi } from "vitest";
import {
  evaluateHeuristicSemanticSupport,
  verifySemanticSupportBatch,
} from "@/server/evidence/verify-semantic-support";
import { verifyQuotation } from "@/server/evidence/verify-quotation";

describe("verifySemanticSupport", () => {
  const source =
    "Patients must be able to book an appointment online and receive an automated confirmation email. We also want some kind of patient portal where returning patients can maybe pay bills later.";

  it("supports a specific requirement entailed by its verified quote", () => {
    const span = verifyQuotation(
      source,
      "Patients must be able to book an appointment online"
    );
    const result = evaluateHeuristicSemanticSupport({
      tempId: "req_1",
      statement: "Patients can book an appointment online through the website.",
      classification: "confirmed",
      sourceSpan: span,
    });

    expect(result.status).toBe("supported");
  });

  it("downgrades hedged quotations to partial even when quote exists verbatim", () => {
    const span = verifyQuotation(
      source,
      "some kind of patient portal where returning patients can maybe pay bills later"
    );
    const result = evaluateHeuristicSemanticSupport({
      tempId: "req_2",
      statement: "Include a patient portal with online bill payments.",
      classification: "confirmed",
      sourceSpan: span,
    });

    expect(result.status).toBe("partial");
    expect(result.rationale.toLowerCase()).toContain("tentative");
  });

  it("flags an unrelated verbatim quote as unsupported", () => {
    const span = verifyQuotation(
      source,
      "receive an automated confirmation email"
    );
    const result = evaluateHeuristicSemanticSupport({
      tempId: "req_3",
      statement: "Integrate Salesforce CRM with bi-directional webhook syncing.",
      classification: "confirmed",
      sourceSpan: span,
    });

    expect(result.status).toBe("unsupported");
  });

  it("uses the stricter verdict between the Gemini audit runner and heuristics", async () => {
    const span = verifyQuotation(
      source,
      "some kind of patient portal where returning patients can maybe pay bills later"
    );
    const mockRunner = vi.fn().mockResolvedValue(
      new Map([
        [
          "req_2",
          {
            status: "supported" as const,
            confidence: "high" as const,
            rationale: "Mentions patient portal.",
          },
        ],
      ])
    );

    const batch = await verifySemanticSupportBatch(
      source,
      [
        {
          tempId: "req_2",
          statement: "Build a patient portal with online bill payments.",
          classification: "confirmed",
          sourceSpan: span,
        },
      ],
      mockRunner
    );

    expect(mockRunner).toHaveBeenCalledTimes(1);
    expect(batch.mode).toBe("gemini");
    expect(batch.results.get("req_2")?.status).toBe("partial");
    expect(batch.results.get("req_2")?.checkedBy).toBe("gemini_and_heuristic");
  });

  it("falls back transparently to heuristics if the secondary audit fails", async () => {
    const span = verifyQuotation(
      source,
      "Patients must be able to book an appointment online"
    );
    const failingRunner = vi.fn().mockRejectedValue(new Error("timeout"));

    const batch = await verifySemanticSupportBatch(
      source,
      [
        {
          tempId: "req_1",
          statement: "Patients can book appointments online.",
          classification: "confirmed",
          sourceSpan: span,
        },
      ],
      failingRunner
    );

    expect(batch.mode).toBe("heuristic");
    expect(batch.warning).toBeTruthy();
    expect(batch.results.get("req_1")?.checkedBy).toBe("heuristic_fallback");
  });
});
