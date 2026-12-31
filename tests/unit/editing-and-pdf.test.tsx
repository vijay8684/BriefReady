// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AnalysisResults } from "@/components/results/AnalysisResults";
import { generateBriefPdfBlob, buildPdfFilename } from "@/lib/pdf/download-pdf";
import type { BriefAnalysisResult } from "@/types";

function makeSampleBrief(): BriefAnalysisResult {
  return {
    id: "brief_test",
    analyzedAt: "2026-12-29T00:00:00.000Z",
    modelUsed: "gemini-helium",
    projectTitle: "BrightSmile Clinic Website",
    summary: "Five-page dental website with online booking.",
    originalRequest:
      "We need five pages and online booking. Maybe add a patient portal later.",
    confirmedRequirements: [
      {
        id: "req_1",
        title: "Online appointment booking",
        statement: "Patients can book appointments online.",
        originalStatement: "Patients can book appointments online.",
        classification: "confirmed",
        originalClassification: "confirmed",
        category: "Functionality",
        evidenceStale: false,
        evidence: {
          quote: "We need five pages and online booking.",
          sourceSpan: {
            quote: "We need five pages and online booking.",
            start: 0,
            end: 37,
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
      },
    ],
    unclearRequirements: [
      {
        id: "req_2",
        title: "Patient portal",
        statement: "Return visits portal with optional billing.",
        originalStatement: "Return visits portal with optional billing.",
        classification: "unclear",
        originalClassification: "unclear",
        category: "Scope",
        evidenceStale: false,
        clarificationNeeded: "Confirm whether portal is in MVP.",
        evidence: {
          quote: "Maybe add a patient portal later.",
          sourceSpan: {
            quote: "Maybe add a patient portal later.",
            start: 38,
            end: 71,
            verified: true,
            matchType: "exact",
          },
          semanticSupport: {
            status: "partial",
            confidence: "high",
            rationale: "Uses hedging phrase 'maybe'.",
            checkedBy: "gemini_and_heuristic",
          },
        },
      },
    ],
    missingDecisions: [
      {
        id: "miss_1",
        topic: "Hosting provider",
        description: "No hosting platform specified.",
        whyItMatters: "Needed for deployment planning.",
        impact: "medium",
        category: "Technical",
      },
    ],
    contradictions: [],
    deliverables: [
      {
        id: "del_1",
        title: "Booking workflow",
        description: "Responsive booking form and email confirmation.",
        status: "included",
        linkedRequirementIds: ["req_1"],
        completed: false,
      },
    ],
    clientQuestions: [
      {
        id: "q_1",
        question: "Should the patient portal be included in Phase 1?",
        rationale: "Clarifies MVP scope.",
        relatedType: "unclear_requirement",
        relatedIds: ["req_2"],
        priority: "high",
        priorityScore: 80,
        blocking: true,
        impact: "high",
        uncertainty: "high",
      },
    ],
    metadata: {
      totalAtomicRequirements: 2,
      downgradedCount: 0,
      unverifiedQuoteCount: 0,
      warnings: [],
      semanticCheckMode: "gemini",
    },
  };
}

afterEach(() => {
  cleanup();
});

describe("AnalysisResults evidence integrity & PDF export", () => {
  it("preserves evidence verification when only title/category are edited", async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();
    render(<AnalysisResults analysis={makeSampleBrief()} onChange={handleChange} />);

    await user.click(
      screen.getByRole("button", { name: "Edit Online appointment booking" })
    );
    const titleInput = screen.getByRole("textbox", { name: "Edit requirement title" });
    await user.clear(titleInput);
    await user.type(titleInput, "Online booking flow");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    const updated = handleChange.mock.calls[0]?.[0] as BriefAnalysisResult;
    expect(updated.confirmedRequirements).toHaveLength(1);
    expect(updated.confirmedRequirements[0]?.title).toBe("Online booking flow");
    expect(updated.confirmedRequirements[0]?.evidenceStale).toBe(false);
    expect(updated.confirmedRequirements[0]?.evidence.semanticSupport.status).toBe(
      "supported"
    );
  });

  it("invalidates evidence and moves confirmed requirement to unclear when statement is edited", async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();
    const { rerender } = render(
      <AnalysisResults analysis={makeSampleBrief()} onChange={handleChange} />
    );

    await user.click(
      screen.getByRole("button", { name: "Edit Online appointment booking" })
    );
    const stmtInput = screen.getByRole("textbox", {
      name: "Edit requirement statement",
    });
    await user.clear(stmtInput);
    await user.type(stmtInput, "Patients can book and pay with Stripe.");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    const updated = handleChange.mock.calls[0]?.[0] as BriefAnalysisResult;
    expect(updated.confirmedRequirements).toHaveLength(0);
    expect(updated.unclearRequirements).toHaveLength(2);
    const editedItem = updated.unclearRequirements[0]!;
    expect(editedItem.evidenceStale).toBe(true);
    expect(editedItem.originalStatement).toBe("Patients can book appointments online.");
    expect(editedItem.evidence.quote).toBe("We need five pages and online booking.");

    // Verify stale UI badge & pre-edit quote label render accurately
    rerender(<AnalysisResults analysis={updated} onChange={handleChange} />);
    expect(
      screen.getByText("Edited — evidence review required")
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Original supporting quotation \(pre-edit\)/i)
    ).toBeInTheDocument();
    // Technical pre-edit verification details live behind the collapsed toggle
    const unclearRow = screen.getByTestId("requirement-unclear-req_1");
    expect(
      within(unclearRow).queryByText(/Re-verification required \(prior: supported\)/i)
    ).toBeNull();
    await user.click(within(unclearRow).getByRole("button", { name: /Evidence details/i }));
    expect(
      within(unclearRow).getByText(/Re-verification required \(prior: supported\)/i)
    ).toBeInTheDocument();
  });

  it("prevents promoting unclear requirements into confirmed and stores manual acceptance separately", async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();
    render(<AnalysisResults analysis={makeSampleBrief()} onChange={handleChange} />);

    const unclearRow = screen.getByTestId("requirement-unclear-req_2");
    expect(within(unclearRow).queryByRole("button", { name: /^Confirm$/i })).toBeNull();

    await user.click(
      within(unclearRow).getByRole("button", { name: /Mark manually accepted/i })
    );

    const updated = handleChange.mock.calls[0]?.[0] as BriefAnalysisResult;
    expect(updated.confirmedRequirements).toHaveLength(1);
    expect(updated.unclearRequirements).toHaveLength(1);
    expect(updated.unclearRequirements[0]?.manualDecision).toBe("accepted");
    expect(updated.unclearRequirements[0]?.classification).toBe("unclear");
  });

  it("generates a real PDF blob including edited and manually accepted metadata", async () => {
    const edited = makeSampleBrief();
    edited.projectTitle = "Edited BrightSmile Brief";
    edited.deliverables[0]!.completed = true;
    edited.unclearRequirements[0]!.evidenceStale = true;
    edited.unclearRequirements[0]!.manualDecision = "accepted";

    const blob = await generateBriefPdfBlob(edited);
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe("application/pdf");
    expect(blob.size).toBeGreaterThan(1500);
    expect(buildPdfFilename(edited.projectTitle)).toBe(
      "edited-brightsmile-brief-briefready.pdf"
    );
  });
});
