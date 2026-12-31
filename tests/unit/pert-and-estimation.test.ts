import { describe, expect, it, vi } from "vitest";
import {
  calculateEstimateSummary,
  calculatePertHours,
  checkEstimateStaleness,
  computeRequirementFingerprint,
  validateTaskHours,
} from "@/lib/utils/pert";
import {
  InsufficientScopeError,
  filterVerifiedConfirmedRequirements,
  generatePreliminaryEstimate,
  normalizeAndValidateEstimateTasks,
} from "@/server/estimation/generate-estimate";
import { generateBriefPdfBlob } from "@/lib/pdf/download-pdf";
import { formatCompleteBrief } from "@/lib/utils/format-brief";
import type { BriefAnalysisResult, RequirementItem } from "@/types";

function makeReq(overrides: Partial<RequirementItem> = {}): RequirementItem {
  return {
    id: "req_1",
    title: "Online appointment booking",
    statement: "Patients can book appointments online.",
    originalStatement: "Patients can book appointments online.",
    classification: "confirmed",
    originalClassification: "confirmed",
    category: "Functionality",
    evidenceStale: false,
    evidence: {
      quote: "book appointments online",
      sourceSpan: {
        quote: "book appointments online",
        start: 0,
        end: 24,
        verified: true,
        matchType: "exact",
      },
      semanticSupport: {
        status: "supported",
        confidence: "high",
        rationale: "Directly stated.",
        checkedBy: "gemini_and_heuristic",
      },
    },
    ...overrides,
  };
}

describe("PERT & cost calculations", () => {
  it("computes E = (O + 4M + P) / 6 accurately", () => {
    expect(calculatePertHours(2, 5, 14)).toBe(6);
    expect(calculatePertHours(4, 8, 12)).toBe(8);
    expect(calculatePertHours(1, 2, 6)).toBe(2.5);
  });

  it("enforces O > 0, M >= O, P >= M", () => {
    expect(validateTaskHours(0, 2, 4)).toMatch(/greater than 0/i);
    expect(validateTaskHours(5, 4, 8)).toMatch(/greater than or equal to optimistic/i);
    expect(validateTaskHours(2, 6, 5)).toMatch(/greater than or equal to most-likely/i);
    expect(validateTaskHours(2, 4, 8)).toBeNull();
  });

  it("calculates effort totals, labour cost, contingency, and separate external expenses", () => {
    const summary = calculateEstimateSummary({
      tasks: [
        {
          id: "t1",
          name: "Booking UI",
          description: "Form and calendar.",
          linkedRequirementIds: ["req_1"],
          optimisticHours: 4,
          mostLikelyHours: 8,
          pessimisticHours: 12,
          assumptions: [],
          dependencies: [],
        },
        {
          id: "t2",
          name: "Email confirmation",
          description: "Confirmation emails.",
          linkedRequirementIds: ["req_1"],
          optimisticHours: 2,
          mostLikelyHours: 4,
          pessimisticHours: 6,
          assumptions: [],
          dependencies: ["t1"],
        },
      ],
      hourlyRate: 1500,
      contingencyPercent: 20,
      externalExpenses: [{ id: "e1", name: "Domain", amount: 1200 }],
    });

    expect(summary.totalOptimisticHours).toBe(6);
    expect(summary.totalExpectedHours).toBe(12);
    expect(summary.totalPessimisticHours).toBe(18);
    expect(summary.optimisticLabourCost).toBe(9000);
    expect(summary.expectedLabourCost).toBe(18000);
    expect(summary.pessimisticLabourCost).toBe(27000);
    expect(summary.contingencyAmount).toBe(3600);
    expect(summary.suggestedPlanningBudget).toBe(21600);
    // External expenses remain strictly separate from labour/contingency budget
    expect(summary.externalExpensesTotal).toBe(1200);
  });

  it("calculates exact full-precision PERT pricing for O=2, M=4, P=8, rate=₹500, contingency=15%", () => {
    const summary = calculateEstimateSummary({
      tasks: [
        {
          id: "t_fixture",
          name: "Fixture Task",
          description: "Exact precision fixture.",
          linkedRequirementIds: ["req_1"],
          optimisticHours: 2,
          mostLikelyHours: 4,
          pessimisticHours: 8,
          assumptions: [],
          dependencies: [],
        },
      ],
      hourlyRate: 500,
      contingencyPercent: 15,
      externalExpenses: [{ id: "exp_1", name: "Hosting", amount: 1000 }],
    });

    expect(summary.totalExpectedHours).toBe(4.33);
    expect(summary.expectedLabourCost).toBeCloseTo(2166.67, 2);
    expect(summary.contingencyAmount).toBeCloseTo(325, 2);
    expect(summary.suggestedPlanningBudget).toBeCloseTo(2491.67, 2);
    expect(summary.externalExpensesTotal).toBe(1000);
    expect(summary.totalEstimatedCostWithExpenses).toBeCloseTo(3491.67, 2);
  });

  it("returns null labour costs when hourly rate has not been entered", () => {
    const summary = calculateEstimateSummary({
      tasks: [
        {
          id: "t1",
          name: "Core page",
          description: "Build home page.",
          linkedRequirementIds: ["req_1"],
          optimisticHours: 2,
          mostLikelyHours: 4,
          pessimisticHours: 6,
          assumptions: [],
          dependencies: [],
        },
      ],
      hourlyRate: null,
      contingencyPercent: 15,
      externalExpenses: [],
    });

    expect(summary.expectedLabourCost).toBeNull();
    expect(summary.contingencyAmount).toBeNull();
    expect(summary.suggestedPlanningBudget).toBeNull();
  });

  it("invalidates estimate when linked requirement is edited, downgraded, or deleted", () => {
    const req = makeReq();
    const hashes = { [req.id]: computeRequirementFingerprint(req) };

    expect(checkEstimateStaleness([req.id], hashes, [req]).isStale).toBe(false);

    const edited = makeReq({ statement: "Book and pay online.", evidenceStale: true });
    expect(checkEstimateStaleness([req.id], hashes, [edited]).isStale).toBe(true);

    // Deleted/moved out of confirmed
    expect(checkEstimateStaleness([req.id], hashes, []).isStale).toBe(true);
  });
});

describe("generatePreliminaryEstimate", () => {
  it("excludes unclear, stale, unverified, and unsupported requirements", () => {
    const valid = makeReq({ id: "req_ok" });
    const unclear = makeReq({ id: "req_unclear", classification: "unclear" });
    const stale = makeReq({ id: "req_stale", evidenceStale: true });
    const unsupported = makeReq({
      id: "req_unsup",
      evidence: {
        ...valid.evidence,
        semanticSupport: {
          status: "unsupported",
          confidence: "high",
          rationale: "Negated.",
          checkedBy: "gemini_and_heuristic",
        },
      },
    });

    const filtered = filterVerifiedConfirmedRequirements([
      valid,
      unclear,
      stale,
      unsupported,
    ]);
    expect(filtered.map((r) => r.id)).toEqual(["req_ok"]);
  });

  it("rejects estimation when zero verified Confirmed requirements exist", async () => {
    await expect(
      generatePreliminaryEstimate({
        projectTitle: "Demo",
        summary: "Summary",
        confirmedRequirements: [makeReq({ classification: "unclear" })],
        deliverables: [],
      })
    ).rejects.toBeInstanceOf(InsufficientScopeError);
  });

  it("rejects tasks with fabricated requirement IDs or invalid O/M/P ordering", () => {
    const { tasks, rejectedCount } = normalizeAndValidateEstimateTasks(
      [
        {
          id: "t_good",
          name: "Booking flow",
          description: "Implement booking.",
          linkedRequirementIds: ["req_1", "fake_99"],
          optimisticHours: 3,
          mostLikelyHours: 5,
          pessimisticHours: 9,
          assumptions: ["API available"],
          dependencies: ["t_missing"],
        },
        {
          id: "t_bad_link",
          name: "Unlinked task",
          description: "Should drop.",
          linkedRequirementIds: ["fake_99"],
          optimisticHours: 2,
          mostLikelyHours: 3,
          pessimisticHours: 4,
          assumptions: [],
          dependencies: [],
        },
        {
          id: "t_bad_hours",
          name: "Bad hours",
          description: "M < O.",
          linkedRequirementIds: ["req_1"],
          optimisticHours: 6,
          mostLikelyHours: 4,
          pessimisticHours: 8,
          assumptions: [],
          dependencies: [],
        },
      ],
      new Set(["req_1"])
    );

    expect(rejectedCount).toBe(2);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]?.linkedRequirementIds).toEqual(["req_1"]);
    expect(tasks[0]?.dependencies).toEqual([]);
  });

  it("produces an estimate with null hourlyRate and baseline fingerprints via mocked Gemini", async () => {
    const req = makeReq();
    const generateJson = vi.fn().mockResolvedValue({
      model: "gemini-3.5-flash-lite",
      text: JSON.stringify({
        tasks: [
          {
            id: "task_1",
            name: "Appointment Booking",
            description: "Build appointment form.",
            linkedRequirementIds: ["req_1"],
            optimisticHours: 4,
            mostLikelyHours: 8,
            pessimisticHours: 14,
            assumptions: ["No payment gateway"],
            dependencies: [],
          },
        ],
      }),
    });

    const estimate = await generatePreliminaryEstimate(
      {
        projectTitle: "Clinic Site",
        summary: "Dental booking website",
        confirmedRequirements: [req],
        deliverables: [],
      },
      { generateJson }
    );

    expect(estimate.hourlyRate).toBeNull();
    expect(estimate.currency).toBe("INR");
    expect(estimate.baselineConfirmedIds).toEqual(["req_1"]);
    expect(estimate.tasks).toHaveLength(1);

    const brief: BriefAnalysisResult = {
      id: "brief_1",
      analyzedAt: "2026-12-31T00:00:00.000Z",
      modelUsed: "gemini-3.5-flash-lite",
      projectTitle: "Clinic Site",
      summary: "Dental booking website",
      originalRequest: "Build a clinic site where patients book appointments online.",
      confirmedRequirements: [req],
      unclearRequirements: [],
      missingDecisions: [],
      contradictions: [],
      deliverables: [],
      clientQuestions: [],
      metadata: {
        totalAtomicRequirements: 1,
        downgradedCount: 0,
        unverifiedQuoteCount: 0,
        warnings: [],
        semanticCheckMode: "gemini",
      },
    };

    const editedEstimate = { ...estimate, hourlyRate: 1200 };
    const copied = formatCompleteBrief(brief, { estimate: editedEstimate });
    expect(copied).toContain("Preliminary Project Estimate");
    expect(copied).toContain("1,200");

    const pdfBlob = await generateBriefPdfBlob(brief, { estimate: editedEstimate });
    expect(pdfBlob.type).toBe("application/pdf");
    expect(pdfBlob.size).toBeGreaterThan(1500);
  });
});
