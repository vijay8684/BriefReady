import { describe, expect, it, vi } from "vitest";
import { normalizeAnalysisResults } from "@/server/analysis/normalize-results";
import { prioritizeAndDeduplicateQuestions } from "@/server/questions/prioritize-questions";

describe("normalizeAnalysisResults", () => {
  const originalRequest =
    "We need online booking with confirmation emails. We also want maybe a billing portal later. Launch by June 15. Actually, early July works fine.";

  it("downgrades weak requirements, enforces deliverable traceability, and validates question references", async () => {
    const auditRunner = vi.fn().mockResolvedValue([
      {
        tempId: "req_1",
        status: "supported" as const,
        confidence: "high" as const,
        rationale: "Directly stated in quote.",
      },
      {
        tempId: "req_2",
        status: "partial" as const,
        confidence: "high" as const,
        rationale: "Tentative language used.",
      },
    ]);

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
            // Duplicate req_1 plus fabricated req_999 must be cleaned
            linkedRequirementTempIds: ["req_1", "req_1", "req_999"],
          },
          {
            tempId: "del_2",
            title: "Unlinked included deliverable",
            description: "Should be downgraded to conditional.",
            status: "included",
            linkedRequirementTempIds: ["req_999"],
          },
          {
            tempId: "del_3",
            title: "Portal phase",
            description: "Linked to downgraded unclear req_2.",
            status: "included",
            linkedRequirementTempIds: ["req_1", "req_2"],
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
          {
            question: "Question referencing wrong item type?",
            rationale: "Points to missing decision while claiming contradiction.",
            relatedType: "contradiction",
            relatedTempIds: ["miss_1"],
            blocking: true,
            impact: "high",
            uncertainty: "high",
          },
          {
            question: "Question pointing at confirmed requirement?",
            rationale: "req_1 remained confirmed.",
            relatedType: "unclear_requirement",
            relatedTempIds: ["req_1"],
            blocking: false,
            impact: "low",
            uncertainty: "low",
          },
        ],
      },
    });

    // Only req_1 remains confirmed and preserves originalStatement
    expect(result.confirmedRequirements).toHaveLength(1);
    expect(result.confirmedRequirements[0]?.title).toBe("Online booking");
    expect(result.confirmedRequirements[0]?.originalStatement).toBe(
      "Support online booking with confirmation emails."
    );

    // req_2 (hedged/partial) and req_3 (unverified quote) are downgraded to unclear
    expect(result.unclearRequirements).toHaveLength(2);
    expect(result.metadata.downgradedCount).toBe(2);
    expect(result.metadata.unverifiedQuoteCount).toBe(1);

    // Deliverable traceability checks
    expect(result.deliverables[0]?.status).toBe("included");
    expect(result.deliverables[0]?.linkedRequirementIds).toEqual(["req_1"]);

    expect(result.deliverables[1]?.status).toBe("conditional");
    expect(result.deliverables[1]?.originalStatus).toBe("included");
    expect(result.deliverables[1]?.linkedRequirementIds).toEqual([]);

    expect(result.deliverables[2]?.status).toBe("conditional");
    expect(result.deliverables[2]?.originalStatus).toBe("included");
    expect(result.deliverables[2]?.linkedRequirementIds).toEqual(["req_1", "req_2"]);

    // Contradiction preserves both verbatim quotes with verified spans
    expect(result.contradictions).toHaveLength(1);
    expect(result.contradictions[0]?.statementA.sourceSpan.verified).toBe(true);
    expect(result.contradictions[0]?.statementB.sourceSpan.verified).toBe(true);

    // Missing decision carries no quote property
    expect(result.missingDecisions[0]).not.toHaveProperty("quote");

    // Only the properly grounded contradiction question survives!
    expect(result.clientQuestions).toHaveLength(1);
    expect(result.clientQuestions[0]?.relatedIds).toEqual(["con_1"]);
  });
});

describe("prioritizeAndDeduplicateQuestions", () => {
  it("deduplicates near-identical questions, rejects bad refs, and ranks blocking contradictions first", () => {
    const maps = {
      unclearRequirementTempIdMap: new Map<string, string>(),
      missingDecisionTempIdMap: new Map<string, string>([["miss_1", "miss_1"]]),
      contradictionTempIdMap: new Map<string, string>([["con_1", "con_1"]]),
    };

    const { questions, excludedCount, warnings } =
      prioritizeAndDeduplicateQuestions(
        [
          {
            question: "Which email service should send appointment confirmations",
            rationale: "Needed for email setup.",
            relatedType: "missing_decision",
            relatedTempIds: ["miss_1", "miss_1", "unknown_9"],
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
          {
            question: "Unlinked question with fabricated reference?",
            rationale: "Should be excluded.",
            relatedType: "missing_decision",
            relatedTempIds: ["miss_999"],
            blocking: false,
            impact: "high",
            uncertainty: "high",
          },
        ],
        maps
      );

    expect(excludedCount).toBe(1);
    expect(warnings.length).toBeGreaterThan(0);
    expect(questions).toHaveLength(2);
    expect(questions[0]?.priority).toBe("high");
    expect(questions[0]?.blocking).toBe(true);
    expect(questions[1]?.relatedIds).toEqual(["miss_1"]);
    expect(questions[1]?.question.endsWith("?")).toBe(true);
  });
});
