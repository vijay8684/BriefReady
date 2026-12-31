import { describe, expect, it, vi } from "vitest";
import {
  generateProjectExecutionPlan,
  normalizeExecutionPlan,
} from "@/server/execution-plan/generate-plan";
import { buildEstimateFromExecutionPlan, checkEstimateStaleness } from "@/lib/utils/pert";
import { generateBriefPdfBlob } from "@/lib/pdf/download-pdf";
import { formatCompleteBrief } from "@/lib/utils/format-brief";
import type { BriefAnalysisResult, RequirementItem } from "@/types";

function makeConfirmed(id: string, title: string, statement: string, quote: string): RequirementItem {
  return {
    id,
    title,
    statement,
    originalStatement: statement,
    classification: "confirmed",
    originalClassification: "confirmed",
    category: "Functionality",
    evidenceStale: false,
    evidence: {
      quote,
      sourceSpan: {
        quote,
        start: 0,
        end: quote.length,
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
  };
}

describe("normalizeExecutionPlan & traceability", () => {
  const originalRequest =
    "Build a portfolio website using Next.js and Tailwind CSS with dark blue accents. Include a case study grid and contact form. Maybe add a blog later.";

  it("verifies client-specified tech & design quotes and demotes unverified claims to ai_proposed", () => {
    const plan = normalizeExecutionPlan({
      modelUsed: "gemini-3.5-flash-lite",
      originalRequest,
      allowedConfirmedIds: new Set(["req_1", "req_2"]),
      baselineRequirementHashes: {
        req_1: "confirmed|false|Case studies",
        req_2: "confirmed|false|Contact form",
      },
      raw: {
        projectType: "Portfolio Website",
        overview: "Clean responsive portfolio site.",
        techStack: [
          {
            layer: "Frontend",
            recommended: "Next.js & Tailwind CSS",
            rationale: "Explicitly requested by the client.",
            source: "client_specified",
            quote: "using Next.js and Tailwind CSS",
            alternatives: [],
          },
          {
            layer: "Database",
            recommended: "PostgreSQL",
            rationale: "Client allegedly asked for Postgres.",
            source: "client_specified",
            quote: "use PostgreSQL everywhere",
            alternatives: ["SQLite"],
          },
        ],
        designDirection: {
          status: "client_specified",
          clientPreferences: [
            {
              aspect: "Colors",
              value: "Dark blue accents",
              quote: "dark blue accents",
            },
            {
              aspect: "Typography",
              value: "Comic Sans",
              quote: "use Comic Sans",
            },
          ],
          proposedDirection: {
            mood: "Calm & editorial",
            colors: "Dark blue accent on light neutral canvas",
            typography: "Inter sans-serif",
            layout: "Grid showcase with clear CTAs",
            spacing: "4px / 8px scale",
          },
          rationale: "Fits a UX portfolio.",
        },
        engineeringPractices: [
          {
            practice: "Responsive layout",
            rationale: "Recruiters browse on mobile and desktop.",
            appliesToPhase: "Frontend implementation",
          },
        ],
        steps: [
          {
            id: "task_1",
            phase: "Repository and development-environment setup",
            title: "Scaffold Next.js + Tailwind project",
            whatToDo: "Create Next.js app with TypeScript strict mode and Tailwind CSS.",
            whyNecessary: "Foundation for all pages.",
            toolsAndTech: ["Next.js", "Tailwind CSS"],
            origin: "prerequisite",
            linkedRequirementIds: [],
            dependencies: [],
            expectedOutput: "Running starter repo.",
            completionCriteria: "Dev server starts cleanly.",
            recommendedTests: ["Build check"],
            risksOrDecisions: [],
            blockedByPendingDecision: false,
            optimisticHours: 2,
            mostLikelyHours: 3,
            pessimisticHours: 5,
          },
          {
            id: "task_2",
            phase: "Core feature implementation",
            title: "Build case study showcase grid",
            whatToDo: "Implement responsive case study grid using req_1.",
            whyNecessary: "Core portfolio value.",
            toolsAndTech: ["React", "Tailwind CSS"],
            origin: "requirement",
            linkedRequirementIds: ["req_1", "fake_999"],
            dependencies: ["task_1", "task_2", "task_999"],
            expectedOutput: "Responsive grid page.",
            completionCriteria: "Renders cleanly on mobile and desktop.",
            recommendedTests: ["Playwright responsive check"],
            risksOrDecisions: [],
            blockedByPendingDecision: false,
            optimisticHours: 4,
            mostLikelyHours: 6,
            pessimisticHours: 10,
          },
          {
            id: "task_3",
            phase: "Core feature implementation",
            title: "Unlinked blog draft",
            whatToDo: "Placeholder task referencing only unclear blog idea.",
            whyNecessary: "Future option.",
            toolsAndTech: ["MDX"],
            origin: "requirement",
            linkedRequirementIds: ["req_unclear"],
            dependencies: ["task_1"],
            expectedOutput: "Blog prototype.",
            completionCriteria: "Draft approved.",
            recommendedTests: [],
            risksOrDecisions: ["Blog scope is unclear"],
            blockedByPendingDecision: true,
          },
        ],
      },
    });

    // Tech stack honesty: Next.js verified client_specified; fabricated Postgres demoted to ai_proposed
    expect(plan.techStack[0]?.source).toBe("client_specified");
    expect(plan.techStack[0]?.approvalStatus).toBe("client_specified");
    expect(plan.techStack[1]?.source).toBe("ai_proposed");
    expect(plan.techStack[1]?.approvalStatus).toBe("pending_approval");

    // Design prefs: verified dark blue kept, fabricated Comic Sans dropped
    expect(plan.designDirection.status).toBe("client_specified");
    expect(plan.designDirection.clientPreferences).toHaveLength(1);
    expect(plan.designDirection.clientPreferences[0]?.value).toBe("Dark blue accents");

    // Task traceability & dependency cleanup
    expect(plan.steps[1]?.linkedRequirementIds).toEqual(["req_1"]);
    expect(plan.steps[1]?.dependencies).toEqual(["task_1"]); // self-dep & unknown removed

    // Requirement task without valid confirmed link downgraded to recommendation & blocked
    expect(plan.steps[2]?.origin).toBe("recommendation");
    expect(plan.steps[2]?.linkedRequirementIds).toEqual([]);
    expect(plan.steps[2]?.status).toBe("blocked");
  });

  it("shares task IDs with PERT estimate, preserves edited hours, and detects scope staleness", () => {
    const req1 = makeConfirmed("req_1", "Case studies", "Display case studies.", "case study grid");
    const plan = normalizeExecutionPlan({
      modelUsed: "gemini-3.5-flash-lite",
      originalRequest: "Build a portfolio with a case study grid.",
      allowedConfirmedIds: new Set(["req_1"]),
      baselineRequirementHashes: {
        req_1: "confirmed|false|Display case studies.",
      },
      raw: {
        projectType: "Portfolio Website",
        overview: "Showcase site.",
        techStack: [
          { layer: "Frontend", recommended: "Next.js", rationale: "Fast.", source: "ai_proposed", alternatives: [] },
        ],
        designDirection: {
          status: "open_decision",
          clientPreferences: [],
          proposedDirection: { mood: "Minimal", colors: "Slate", typography: "Inter", layout: "Grid", spacing: "8px" },
          rationale: "Clean.",
        },
        engineeringPractices: [],
        steps: [
          {
            id: "task_grid",
            phase: "Frontend implementation",
            title: "Build case study grid",
            whatToDo: "Create responsive grid component.",
            whyNecessary: "Shows work.",
            toolsAndTech: ["React"],
            origin: "requirement",
            linkedRequirementIds: ["req_1"],
            dependencies: [],
            expectedOutput: "Grid page.",
            completionCriteria: "Works on mobile.",
            recommendedTests: [],
            risksOrDecisions: [],
            blockedByPendingDecision: false,
            optimisticHours: 3,
            mostLikelyHours: 5,
            pessimisticHours: 9,
          },
          {
            id: "task_opt",
            phase: "Core feature implementation",
            title: "Optional animation polish",
            whatToDo: "Add subtle transitions.",
            whyNecessary: "Polish.",
            toolsAndTech: ["CSS"],
            origin: "recommendation",
            linkedRequirementIds: [],
            dependencies: [],
            expectedOutput: "Smooth transitions.",
            completionCriteria: "No jank.",
            recommendedTests: [],
            risksOrDecisions: [],
            blockedByPendingDecision: false,
          },
        ],
      },
    });

    const estimate = buildEstimateFromExecutionPlan(plan, null);
    // Optional unlinked recommendation task is NOT silently estimated as approved work
    expect(estimate.tasks.map((t) => t.id)).toEqual(["task_grid"]);
    expect(estimate.hourlyRate).toBeNull();

    // User edits hours & rate, then updates task title in plan -> hours preserved!
    const userEditedEstimate = {
      ...estimate,
      hourlyRate: 2000,
      tasks: [{ ...estimate.tasks[0]!, mostLikelyHours: 7 }],
    };
    plan.steps[0]!.title = "Build filterable case study grid";
    const synced = buildEstimateFromExecutionPlan(plan, userEditedEstimate);
    expect(synced.tasks[0]?.name).toBe("Build filterable case study grid");
    expect(synced.tasks[0]?.mostLikelyHours).toBe(7);
    expect(synced.hourlyRate).toBe(2000);

    // Scope change marks BOTH plan & estimate stale
    const modifiedReq = { ...req1, statement: "Display filterable case studies.", evidenceStale: true };
    expect(
      checkEstimateStaleness(plan.baselineConfirmedIds, plan.baselineRequirementHashes, [modifiedReq]).isStale
    ).toBe(true);
  });

  it("generates plan via mocked Gemini and includes it in copy & PDF export", async () => {
    const req1 = makeConfirmed("req_1", "Product catalog", "Display product catalog.", "product catalog");
    const generateJson = vi.fn().mockResolvedValue({
      model: "gemini-3.5-flash-lite",
      text: JSON.stringify({
        projectType: "E-Commerce Website",
        overview: "Catalog storefront.",
        techStack: [
          { layer: "Frontend", recommended: "Next.js", rationale: "SEO friendly.", source: "ai_proposed", alternatives: [] },
        ],
        designDirection: {
          status: "open_decision",
          clientPreferences: [],
          proposedDirection: { mood: "Clean", colors: "White/Indigo", typography: "Inter", layout: "Cards", spacing: "8px" },
          rationale: "Highlights products.",
        },
        engineeringPractices: [
          { practice: "Input validation", rationale: "Protects API.", appliesToPhase: "Backend" },
        ],
        steps: [
          {
            id: "s1",
            phase: "Frontend implementation",
            title: "Build catalog listing",
            whatToDo: "Create responsive product grid and detail route.",
            whyNecessary: "Core storefront.",
            toolsAndTech: ["Next.js"],
            origin: "requirement",
            linkedRequirementIds: ["req_1"],
            dependencies: [],
            expectedOutput: "Catalog pages.",
            completionCriteria: "All items render on mobile.",
            recommendedTests: ["E2E catalog test"],
            risksOrDecisions: [],
            blockedByPendingDecision: false,
            optimisticHours: 4,
            mostLikelyHours: 8,
            pessimisticHours: 12,
          },
          {
            id: "s2",
            phase: "Testing and quality assurance",
            title: "Run QA checks",
            whatToDo: "Verify mobile layout and links.",
            whyNecessary: "Prevents regressions.",
            toolsAndTech: ["Playwright"],
            origin: "prerequisite",
            linkedRequirementIds: [],
            dependencies: ["s1"],
            expectedOutput: "Passing checks.",
            completionCriteria: "0 critical issues.",
            recommendedTests: ["Playwright suite"],
            risksOrDecisions: [],
            blockedByPendingDecision: false,
            optimisticHours: 2,
            mostLikelyHours: 3,
            pessimisticHours: 5,
          },
        ],
      }),
    });

    const plan = await generateProjectExecutionPlan(
      {
        projectTitle: "ShopFast Store",
        summary: "Online product catalog.",
        originalRequest: "Build an e-commerce store with a product catalog.",
        confirmedRequirements: [req1],
        unclearRequirements: [],
        missingDecisions: [],
        deliverables: [],
      },
      { generateJson }
    );

    const brief: BriefAnalysisResult = {
      id: "brief_ec",
      analyzedAt: "2026-12-31T00:00:00.000Z",
      modelUsed: "gemini-3.5-flash-lite",
      projectTitle: "ShopFast Store",
      summary: "Online product catalog.",
      originalRequest: "Build an e-commerce store with a product catalog.",
      confirmedRequirements: [req1],
      unclearRequirements: [],
      missingDecisions: [],
      contradictions: [],
      deliverables: [],
      clientQuestions: [],
      metadata: { totalAtomicRequirements: 1, downgradedCount: 0, unverifiedQuoteCount: 0, warnings: [], semanticCheckMode: "gemini" },
    };

    const estimate = buildEstimateFromExecutionPlan(plan, null);
    const text = formatCompleteBrief(brief, { executionPlan: plan, estimate });
    expect(text).toContain("Project Execution Plan (E-Commerce Website)");
    expect(text).toContain("Build catalog listing");

    const pdfBlob = await generateBriefPdfBlob(brief, {
      executionPlan: plan,
      estimate: { ...estimate, hourlyRate: 1500 },
      scopeApprovals: {
        req_1: { requirementId: "req_1", decision: "included", updatedAt: "2026-12-31T00:00:00.000Z" },
      },
    });
    expect(pdfBlob.type).toBe("application/pdf");
    expect(pdfBlob.size).toBeGreaterThan(2000);
  });
});
