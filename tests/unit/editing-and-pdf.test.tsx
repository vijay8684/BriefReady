// @vitest-environment jsdom
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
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
        classification: "confirmed",
        originalClassification: "confirmed",
        category: "Functionality",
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
        classification: "unclear",
        originalClassification: "unclear",
        category: "Scope",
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

describe("AnalysisResults editing & PDF export", () => {
  it("updates requirement state when edited and moves items between sections", async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();
    const initial = makeSampleBrief();

    render(<AnalysisResults analysis={initial} onChange={handleChange} />);

    // Edit confirmed requirement title
    await user.click(
      screen.getByRole("button", { name: "Edit Online appointment booking" })
    );
    const titleInput = screen.getByRole("textbox", {
      name: "Edit requirement title",
    });
    await user.clear(titleInput);
    await user.type(titleInput, "Online booking with SMS");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(handleChange).toHaveBeenCalledTimes(1);
    const updated = handleChange.mock.calls[0]?.[0] as BriefAnalysisResult;
    expect(updated.confirmedRequirements[0]?.title).toBe(
      "Online booking with SMS"
    );

    // Move confirmed requirement to Unclear
    const row = screen.getByTestId("requirement-confirmed-req_1");
    await user.click(within(row).getByRole("button", { name: /Mark unclear/i }));

    expect(handleChange).toHaveBeenCalledTimes(2);
    const moved = handleChange.mock.calls[1]?.[0] as BriefAnalysisResult;
    expect(moved.confirmedRequirements).toHaveLength(0);
    expect(moved.unclearRequirements).toHaveLength(2);
  });

  it("generates a real PDF blob from edited brief data", async () => {
    const edited = makeSampleBrief();
    edited.projectTitle = "Edited BrightSmile Brief";
    edited.deliverables[0]!.completed = true;

    const blob = await generateBriefPdfBlob(edited);
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe("application/pdf");
    expect(blob.size).toBeGreaterThan(1500);
    expect(buildPdfFilename(edited.projectTitle)).toBe(
      "edited-brightsmile-brief-briefready.pdf"
    );
  });
});
