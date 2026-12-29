import { describe, expect, it, vi } from "vitest";
import { normalizeAnalysisResults } from "@/server/analysis/normalize-results";
import { prioritizeAndDeduplicateQuestions } from "@/server/questions/prioritize-questions";

describe("normalizeAnalysisResults", () => {
  const originalRequest =
    "We need online booking with confirmation emails. We also want maybe a billing portal later. Launch by June 15. Actually, early July works fine.";

  it("downgrades confirmed items with unverified or semantically weak quotes and preserves contradictions", async () => {
    const auditRunner = vi.fn().mockResolvedValue(
      new Map([
        [
          "req_1",
          {
            status: "supported" as const,
            confidence: "high" as const,
            rationale: "Directly stated in quote.",
          },
        ],
        [
          "req_2",
          {
            status: "partial" as const,
            confidence: "high" as const,
            rationale: "Tentative language used.",
          },
        ],
      ])
    );

    const result = await normalizeAnalysisResults({
      originalRequest,
      modelUsed: "gemini-helium",
      semanticAuditRunner: auditRunner,
      raw: {
        projectTitle: "Dental Site",
        summary: "Clinic website with booking and open timeline decisions.",
        requirements: [
          {
            tempId: "req_1",
            title: "Online booking",
            statement: "Support online booking with confirmation emails.",
            classification: "confirmed",
            category: "Functionality",
            quote: "We need online booking with confirmation emails.",
          },
          {
            tempId: "req_2",
            title: "Billing portal",
            statement: "Provide a complete billing portal at launch.",
            classification: "confirmed",
            category: "Scope",
            quote: "We also want maybe a billing portal later.",
          },
          {
            tempId: "req_3",
            title: "Invented SSO requirement",
            statement: "Integrate SAML enterprise SSO login.",
            classification: "confirmed",
            category: "Security",
            quote: "Use Okta SAML single sign-on for all staff.",
          },
        ],
        missingDecisions: [
          {
            tempId: "miss_1",
            topic: "Email provider",
            description: "Transactional email provider is not specified.",
            whyItMatters: "Required to configure confirmation emails.",
            impact: "medium",
            category: "Integration",
          },
        ],
        contradictions: [
          {
            tempId: "con_1",
            topic: "Launch date",
            explanation: "Two different launch targets are mentioned.",
            quoteA: "Launch by June 15.",
            quoteB: "Actually, early July works fine.",
          },
        ],
        deliverables: [
          {
            tempId: "del_1",
            title: "Booking flow",
            description: "Appointment booking and email confirmation flow.",
            status: "included",
            linkedRequirementTempIds: ["req_1"],
          },
        ],
        clientQuestions: [
          {
            question: "Which target launch date should we plan for?",
            rationale: "Resolves conflicting schedule statements.",
            relatedType: "contradiction",
            relatedTempIds: ["con_1"],
            blocking: true,
            impact: "high",
            uncertainty: "high",
          },
        ],
      },
    });

    // Only req_1 remains confirmed
    expect(result.confirmedRequirements).toHaveLength(1);
    expect(result.confirmedRequirements[0]?.title).toBe("Online booking");

    // req_2 (hedged/partial) and req_3 (unverified quote) are downgraded to unclear
    expect(result.unclearRequirements).toHaveLength(2);
    expect(result.metadata.downgradedCount).toBe(2);
    expect(result.metadata.unverifiedQuoteCount).toBe(1);

    // Contradiction preserves both verbatim quotes with verified spans
    expect(result.contradictions).toHaveLength(1);
    expect(result.contradictions[0]?.statementA.sourceSpan.verified).toBe(true);
    expect(result.contradictions[0]?.statementB.sourceSpan.verified).toBe(true);

    // Missing decision carries no quote property
    expect(result.missingDecisions[0]).not.toHaveProperty("quote");

    // Deliverables link to real IDs
    expect(result.deliverables[0]?.linkedRequirementIds).toEqual(["req_1"]);
  });
});

describe("prioritizeAndDeduplicateQuestions", () => {
  it("deduplicates near-identical questions and ranks blocking contradictions first", () => {
    const idMap = new Map<string, string>([
      ["con_1", "con_1"],
      ["miss_1", "miss_1"],
    ]);

    const prioritized = prioritizeAndDeduplicateQuestions(
      [
        {
          question: "Which email service should send appointment confirmations",
          rationale: "Needed for email setup.",
          relatedType: "missing_decision",
          relatedTempIds: ["miss_1"],
          blocking: false,
          impact: "medium",
          uncertainty: "medium",
        },
        {
          question: "Which target launch date should we commit to: June 15 or early July?",
          rationale: "Resolves schedule conflict.",
          relatedType: "contradiction",
          relatedTempIds: ["con_1"],
          blocking: true,
          impact: "high",
          uncertainty: "high",
        },
        {
          question: "Which email service should send the appointment confirmations?",
          rationale: "Duplicate wording.",
          relatedType: "missing_decision",
          relatedTempIds: ["miss_1"],
          blocking: false,
          impact: "low",
          uncertainty: "low",
        },
      ],
      idMap
    );

    expect(prioritized).toHaveLength(2);
    expect(prioritized[0]?.priority).toBe("high");
    expect(prioritized[0]?.blocking).toBe(true);
    expect(prioritized[1]?.question.endsWith("?")).toBe(true);
  });
});
