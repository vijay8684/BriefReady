import { test, expect } from "@playwright/test";

const MOCK_ANALYSIS = {
  ok: true,
  requestId: "req_e2e_1",
  data: {
    id: "brief_e2e_1",
    analyzedAt: "2026-12-29T00:00:00.000Z",
    modelUsed: "gemini-helium",
    projectTitle: "BrightSmile Dental Website",
    summary: "Modern five-page clinic site with online appointment booking.",
    originalRequest:
      "We need five pages and online booking. Maybe add a patient portal later.",
    confirmedRequirements: [
      {
        id: "req_1",
        title: "Five main pages",
        statement:
          "Deliver Home, Services, Our Dentists, Patient Resources, and Contact pages.",
        originalStatement:
          "Deliver Home, Services, Our Dentists, Patient Resources, and Contact pages.",
        classification: "confirmed",
        originalClassification: "confirmed",
        category: "Scope",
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
            rationale: "Directly stated in the request.",
            checkedBy: "gemini_and_heuristic",
          },
        },
      },
    ],
    unclearRequirements: [
      {
        id: "req_2",
        title: "Patient portal",
        statement: "Portal for past visits and potential future bill payments.",
        originalStatement:
          "Portal for past visits and potential future bill payments.",
        classification: "unclear",
        originalClassification: "unclear",
        category: "Functionality",
        evidenceStale: false,
        clarificationNeeded: "Clarify MVP scope for the patient portal.",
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
            rationale: "Contains tentative phrasing.",
            checkedBy: "gemini_and_heuristic",
          },
        },
      },
    ],
    missingDecisions: [
      {
        id: "miss_1",
        topic: "Appointment system integration",
        description: "No booking backend or calendar provider was specified.",
        whyItMatters: "Determines API effort and scheduling rules.",
        impact: "high",
        category: "Integration",
      },
    ],
    contradictions: [
      {
        id: "con_1",
        topic: "Launch date",
        explanation: "Mentions both June 15 and early July.",
        statementA: {
          quote: "Launch by June 15.",
          sourceSpan: {
            quote: "Launch by June 15.",
            start: -1,
            end: -1,
            verified: false,
            matchType: "not_found",
          },
        },
        statementB: {
          quote: "Live until early July.",
          sourceSpan: {
            quote: "Live until early July.",
            start: -1,
            end: -1,
            verified: false,
            matchType: "not_found",
          },
        },
      },
    ],
    deliverables: [
      {
        id: "del_1",
        title: "Five-page marketing site",
        description: "Responsive website matching clinic branding.",
        status: "included",
        linkedRequirementIds: ["req_1"],
        completed: false,
      },
    ],
    clientQuestions: [
      {
        id: "q_1",
        question: "Which target launch date should we commit to: June 15 or early July?",
        rationale: "Resolves conflicting schedule references.",
        relatedType: "contradiction",
        relatedIds: ["con_1"],
        priority: "high",
        priorityScore: 95,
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
  },
};

test("validates input, handles errors, enforces evidence integrity on edits, and exports PDF", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });

  // Empty state visible
  await expect(
    page.getByRole("heading", {
      name: /Turn messy client requests into verified project briefs/i,
    })
  ).toBeVisible();

  // Client-side validation for short input
  await page.getByLabel("Client project request").fill("Too short");
  await page.getByRole("button", { name: "Analyse Request" }).click();
  await expect(page.locator("form").getByRole("alert")).toContainText(
    "at least 20 characters"
  );

  // Simulate API error once, then succeed
  let callCount = 0;
  await page.route("**/api/analyze", async (route) => {
    callCount++;
    if (callCount === 1) {
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({
          ok: false,
          requestId: "req_err",
          error: {
            code: "AI_SERVICE_ERROR",
            message: "Temporary upstream failure.",
          },
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(MOCK_ANALYSIS),
    });
  });

  // Load example and trigger error
  await page.getByRole("button", { name: "Dental clinic booking site" }).click();
  await page.getByRole("button", { name: "Analyse Request" }).click();
  await expect(page.getByText("Temporary upstream failure.")).toBeVisible();

  // Retry succeeds and renders all sections
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(
    page.getByRole("heading", { name: "BrightSmile Dental Website" })
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Five main pages" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Patient portal" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Appointment system integration" })
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Potential Contradictions Flagged" })
  ).toBeVisible();

  // Edit title only -> stays Confirmed
  await page.getByRole("button", { name: "Edit Five main pages" }).click();
  await page.getByRole("textbox", { name: "Edit requirement title" }).fill("Six main clinic pages");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(
    page.getByTestId("requirement-confirmed-req_1")
  ).toBeVisible();

  // Edit statement -> marks evidence stale & moves out of Confirmed into Unclear
  await page.getByRole("button", { name: "Edit Six main clinic pages" }).click();
  await page
    .getByRole("textbox", { name: "Edit requirement statement" })
    .fill("Deliver six pages including a pricing calculator.");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByTestId("requirement-unclear-req_1")).toBeVisible();
  await expect(
    page.getByText("Edited — evidence review required", { exact: true })
  ).toBeVisible();

  // Toggle manual acceptance on Unclear item (stays inside Unclear!)
  await page
    .getByTestId("requirement-unclear-req_2")
    .getByRole("button", { name: /Mark manually accepted/i })
    .click();
  await expect(page.getByText("Manual decision: accepted")).toBeVisible();
  await expect(page.getByTestId("requirement-unclear-req_2")).toBeVisible();

  // Toggle deliverable checkbox
  await page
    .getByRole("checkbox", { name: "Mark Five-page marketing site as complete" })
    .check();
  await expect(page.getByText("1/1 checked")).toBeVisible();

  // PDF button triggers download
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toContain("briefready.pdf");
});
