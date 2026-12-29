import { describe, expect, it } from "vitest";
import {
  validateAnalyzeRequest,
  validateRawGeminiAnalysis,
  ValidationError,
} from "@/server/validation/analysis-validator";

describe("analysis-validator", () => {
  it("accepts valid request text and trims surrounding whitespace", () => {
    const result = validateAnalyzeRequest({
      requestText: "  We need a booking website with five pages and email reminders.  ",
    });
    expect(result.requestText).toBe(
      "We need a booking website with five pages and email reminders."
    );
  });

  it("rejects short requests with INVALID_INPUT", () => {
    expect(() => validateAnalyzeRequest({ requestText: "Too short" })).toThrowError(
      ValidationError
    );
  });

  it("rejects oversized requests exceeding max length", () => {
    expect(() =>
      validateAnalyzeRequest({ requestText: "a".repeat(16000) })
    ).toThrowError(ValidationError);
  });

  it("parses valid fenced JSON from Gemini output", () => {
    const fenced = `\`\`\`json
    {
      "projectTitle": "Clinic Website",
      "summary": "A five-page clinic website with online appointment booking.",
      "requirements": [],
      "missingDecisions": [],
      "contradictions": [],
      "deliverables": [],
      "clientQuestions": []
    }
    \`\`\``;
    const validated = validateRawGeminiAnalysis(fenced);
    expect(validated.projectTitle).toBe("Clinic Website");
  });

  it("rejects duplicate tempIds across generated sections", () => {
    const duplicateJson = JSON.stringify({
      projectTitle: "Clinic Website",
      summary: "A five-page clinic website with online appointment booking.",
      requirements: [
        {
          tempId: "item_1",
          title: "Online booking",
          statement: "Support online appointment booking.",
          classification: "confirmed",
          category: "Functionality",
          quote: "online appointment booking",
        },
      ],
      missingDecisions: [
        {
          tempId: "item_1",
          topic: "Hosting",
          description: "No hosting specified.",
          whyItMatters: "Deployment planning.",
          impact: "medium",
          category: "Technical",
        },
      ],
      contradictions: [],
      deliverables: [],
      clientQuestions: [],
    });

    expect(() => validateRawGeminiAnalysis(duplicateJson)).toThrowError(
      ValidationError
    );
  });

  it("rejects malformed JSON and structurally invalid responses", () => {
    expect(() => validateRawGeminiAnalysis("not json")).toThrowError(
      ValidationError
    );
    expect(() =>
      validateRawGeminiAnalysis(JSON.stringify({ projectTitle: "Missing fields" }))
    ).toThrowError(ValidationError);
  });
});
