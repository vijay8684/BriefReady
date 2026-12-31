import { describe, expect, it, vi } from "vitest";
import {
  evaluateHeuristicSemanticSupport,
  validateSemanticAuditResponse,
  verifySemanticSupportBatch,
} from "@/server/evidence/verify-semantic-support";
import { verifyQuotation } from "@/server/evidence/verify-quotation";

describe("verifySemanticSupport", () => {
  const source =
    "Patients must be able to book an appointment online and receive an automated confirmation email. We also want some kind of patient portal where returning patients can maybe pay bills later. The client does not want Stripe payments.";

  it("never independently approves a requirement as supported via heuristics alone", () => {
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

    expect(result.status).toBe("partial");
    expect(result.confidence).toBe("low");
    expect(result.checkedBy).toBe("heuristic_fallback");
  });

  it("flags negation mismatch as unsupported even with high lexical overlap", () => {
    const span = verifyQuotation(
      source,
      "The client does not want Stripe payments."
    );
    const result = evaluateHeuristicSemanticSupport({
      tempId: "req_neg",
      statement: "Integrate Stripe payments into the checkout flow.",
      classification: "confirmed",
      sourceSpan: span,
    });

    expect(result.status).toBe("unsupported");
    expect(result.rationale.toLowerCase()).toContain("negation");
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

  it("marks unrelated low-overlap quote as partial (not proof of contradiction)", () => {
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

    expect(result.status).toBe("partial");
    expect(result.checkedBy).toBe("heuristic_fallback");
    expect(result.rationale.toLowerCase()).toContain("not proof of contradiction");
  });

  it("accepts clean Gemini 'supported' verdict when heuristics detect no defect", async () => {
    const span = verifyQuotation(
      source,
      "Patients must be able to book an appointment online"
    );
    const mockRunner = vi.fn().mockResolvedValue([
      {
        tempId: "req_1",
        status: "supported" as const,
        confidence: "high" as const,
        rationale: "Directly stated and entailed.",
      },
    ]);

    const batch = await verifySemanticSupportBatch(
      source,
      [
        {
          tempId: "req_1",
          statement: "Patients can book an appointment online.",
          classification: "confirmed",
          sourceSpan: span,
        },
      ],
      mockRunner
    );

    expect(batch.mode).toBe("gemini");
    expect(batch.results.get("req_1")?.status).toBe("supported");
    expect(batch.results.get("req_1")?.checkedBy).toBe("gemini_and_heuristic");
  });

  it("uses the stricter verdict when heuristic detects hedging or negation", async () => {
    const spanHedge = verifyQuotation(
      source,
      "some kind of patient portal where returning patients can maybe pay bills later"
    );
    const spanNeg = verifyQuotation(
      source,
      "The client does not want Stripe payments."
    );
    const mockRunner = vi.fn().mockResolvedValue([
      {
        tempId: "req_2",
        status: "supported" as const,
        confidence: "high" as const,
        rationale: "Mentions patient portal.",
      },
      {
        tempId: "req_neg",
        status: "supported" as const,
        confidence: "high" as const,
        rationale: "Mentions Stripe payments.",
      },
    ]);

    const batch = await verifySemanticSupportBatch(
      source,
      [
        {
          tempId: "req_2",
          statement: "Build a patient portal with online bill payments.",
          classification: "confirmed",
          sourceSpan: spanHedge,
        },
        {
          tempId: "req_neg",
          statement: "Integrate Stripe payments.",
          classification: "confirmed",
          sourceSpan: spanNeg,
        },
      ],
      mockRunner
    );

    expect(batch.results.get("req_2")?.status).toBe("partial");
    expect(batch.results.get("req_neg")?.status).toBe("unsupported");
  });

  it("reports omissions, duplicates, and unexpected IDs in audit response", () => {
    const audit = validateSemanticAuditResponse(
      ["req_1", "req_2", "req_3"],
      [
        { tempId: "req_1", status: "supported", confidence: "high", rationale: "Valid." },
        { tempId: "req_2", status: "supported", confidence: "high", rationale: "Dup 1." },
        { tempId: "req_2", status: "partial", confidence: "medium", rationale: "Dup 2." },
        { tempId: "req_99", status: "supported", confidence: "high", rationale: "Unexpected." },
      ]
    );

    expect(audit.validChecks.size).toBe(1);
    expect(audit.validChecks.has("req_1")).toBe(true);
    expect(audit.duplicateIds).toEqual(["req_2"]);
    expect(audit.unexpectedIds).toEqual(["req_99"]);
    expect(audit.missingIds).toEqual(["req_2", "req_3"]);
  });

  it("marks mode as 'partial' and downgrades omitted items when audit omits a candidate", async () => {
    const span1 = verifyQuotation(
      source,
      "Patients must be able to book an appointment online"
    );
    const span2 = verifyQuotation(
      source,
      "receive an automated confirmation email"
    );
    const partialRunner = vi.fn().mockResolvedValue([
      {
        tempId: "req_1",
        status: "supported" as const,
        confidence: "high" as const,
        rationale: "Directly entailed.",
      },
      // req_2 omitted!
    ]);

    const batch = await verifySemanticSupportBatch(
      source,
      [
        {
          tempId: "req_1",
          statement: "Patients can book an appointment online.",
          classification: "confirmed",
          sourceSpan: span1,
        },
        {
          tempId: "req_2",
          statement: "Send automated confirmation email after booking.",
          classification: "confirmed",
          sourceSpan: span2,
        },
      ],
      partialRunner
    );

    expect(batch.mode).toBe("partial");
    expect(batch.warnings.length).toBeGreaterThan(0);
    expect(batch.results.get("req_1")?.status).toBe("supported");
    expect(batch.results.get("req_2")?.status).toBe("partial");
    expect(batch.results.get("req_2")?.checkedBy).toBe("heuristic_fallback");
  });

  it("falls back conservatively to 'heuristic' when secondary audit fails", async () => {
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
    expect(batch.warnings.length).toBeGreaterThan(0);
    expect(batch.results.get("req_1")?.status).toBe("partial");
    expect(batch.results.get("req_1")?.checkedBy).toBe("heuristic_fallback");
  });
});
