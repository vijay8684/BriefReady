// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  inferRequirementKind,
  isBuildScopeKind,
  isConstraintOrPreferenceKind,
} from "@/lib/utils/requirement-kind";
import {
  filterVerifiedConfirmedRequirements,
  generatePreliminaryEstimate,
  InsufficientScopeError,
  normalizeAndValidateEstimateTasks,
} from "@/server/estimation/generate-estimate";
import { normalizeExecutionPlan } from "@/server/execution-plan/generate-plan";
import { buildEstimateFromExecutionPlan } from "@/lib/utils/pert";
import { ScopeConfirmationPanel } from "@/components/results/ScopeConfirmationPanel";
import { PreliminaryEstimate } from "@/features/estimation/components/PreliminaryEstimate";
import { ProjectExecutionPlanPanel } from "@/features/execution-plan/components/ProjectExecutionPlanPanel";
import { AnalysisResults } from "@/components/results/AnalysisResults";
import { formatCompleteBrief } from "@/lib/utils/format-brief";
import type { BriefAnalysisResult, ProjectEstimate, RequirementItem } from "@/types";
import type { ProjectExecutionPlan } from "@/features/execution-plan/types/plan";

afterEach(() => {
  cleanup();
});

const RESUME_REQUEST = "I want an AI resume builder in 24 hours using Python.";

function makeReq(overrides: Partial<RequirementItem> & Pick<RequirementItem, "id" | "title" | "statement">): RequirementItem {
  const quote = overrides.evidence?.quote ?? RESUME_REQUEST;
  return {
    originalStatement: overrides.statement,
    classification: "confirmed",
    originalClassification: "confirmed",
    category: "Scope",
    evidenceStale: false,
    ...overrides,
    evidence: overrides.evidence ?? {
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

function makeResumeAnalysis(): BriefAnalysisResult {
  const deadlineReq = makeReq({
    id: "req_deadline",
    title: "24-Hour Timeline",
    statement: "Complete the project in 24 hours.",
    category: "Timeline",
    kind: "constraint",
    evidence: {
      quote: "in 24 hours",
      sourceSpan: {
        quote: "in 24 hours",
        start: 27,
        end: 38,
        verified: true,
        matchType: "exact",
      },
      semanticSupport: {
        status: "supported",
        confidence: "high",
        rationale: "Exact deadline stated.",
        checkedBy: "gemini_and_heuristic",
      },
    },
  });

  const pythonReq = makeReq({
    id: "req_python",
    title: "Python Technology Stack",
    statement: "Use Python for development.",
    category: "Technology",
    kind: "technology",
    evidence: {
      quote: "using Python",
      sourceSpan: {
        quote: "using Python",
        start: 39,
        end: 51,
        verified: true,
        matchType: "exact",
      },
      semanticSupport: {
        status: "supported",
        confidence: "high",
        rationale: "Exact language stated.",
        checkedBy: "gemini_and_heuristic",
      },
    },
  });

  const appReq = makeReq({
    id: "req_app",
    title: "AI Resume Builder Application",
    statement: "Build an AI resume builder.",
    category: "Core Scope",
    kind: "feature",
    classification: "unclear",
    originalClassification: "unclear",
    clarificationNeeded: "Define input format, target AI model, and output format.",
    evidence: {
      quote: "I want an AI resume builder",
      sourceSpan: {
        quote: "I want an AI resume builder",
        start: 0,
        end: 27,
        verified: true,
        matchType: "exact",
      },
      semanticSupport: {
        status: "partial",
        confidence: "high",
        rationale: "Core product requested, implementation details missing.",
        checkedBy: "gemini_and_heuristic",
      },
    },
  });

  return {
    id: "brief_resume",
    analyzedAt: "2026-12-31T15:00:00.000Z",
    modelUsed: "gemini-3.5-flash-lite",
    projectTitle: "AI Resume Builder",
    summary: "Python-based AI resume builder requested within a 24-hour timeline.",
    originalRequest: RESUME_REQUEST,
    confirmedRequirements: [deadlineReq, pythonReq],
    unclearRequirements: [appReq],
    missingDecisions: [
      {
        id: "miss_ai",
        topic: "AI provider and model",
        description: "No LLM API or local model was specified.",
        whyItMatters: "Controls API keys, cost, and output quality.",
        impact: "high",
        category: "Integration",
      },
    ],
    contradictions: [],
    deliverables: [
      {
        id: "del_app",
        title: "AI Resume Builder Software",
        description: "A Python-based application that generates resumes using AI.",
        status: "conditional",
        linkedRequirementIds: ["req_app"],
        completed: false,
      },
    ],
    clientQuestions: [
      {
        id: "q_1",
        question: "Should this be a web UI or a command-line script?",
        rationale: "Determines interface effort within 24 hours.",
        relatedType: "unclear_requirement",
        relatedIds: ["req_app"],
        priority: "high",
        priorityScore: 90,
        blocking: true,
        impact: "high",
        uncertainty: "high",
      },
    ],
    metadata: {
      totalAtomicRequirements: 3,
      downgradedCount: 0,
      unverifiedQuoteCount: 0,
      warnings: [],
      semanticCheckMode: "gemini",
    },
  };
}

describe("Resume builder regression: kinds, provenance, scope, estimation & build guide", () => {
  it("separates requirement kinds from evidence classification", () => {
    expect(
      inferRequirementKind({
        title: "24-Hour Timeline",
        statement: "Complete the project in 24 hours.",
        category: "Timeline",
      })
    ).toBe("constraint");
    expect(
      inferRequirementKind({
        title: "Python Language",
        statement: "Use Python for development.",
        category: "Technology",
      })
    ).toBe("technology");
    expect(
      inferRequirementKind({
        title: "Dark mode theme",
        statement: "Use minimalist dark mode aesthetic.",
        category: "Design",
      })
    ).toBe("design");
    expect(isBuildScopeKind("feature")).toBe(true);
    expect(isBuildScopeKind("deliverable")).toBe(true);
    expect(isBuildScopeKind("constraint")).toBe(false);
    expect(isBuildScopeKind("technology")).toBe(false);
    expect(isConstraintOrPreferenceKind("constraint")).toBe(true);
    expect(isConstraintOrPreferenceKind("technology")).toBe(true);
  });

  it("splits bundled 'Python with Streamlit' and demotes unmentioned 'OpenAI'", () => {
    const plan = normalizeExecutionPlan({
      raw: {
        projectType: "AI Resume Builder",
        overview: "Rapid Python-based AI resume generator.",
        techStack: [
          {
            layer: "Backend and Logic",
            recommended: "Python with Streamlit",
            rationale: "Fast web prototype.",
            source: "client_specified",
            quote: "using Python",
            alternatives: ["Flask", "FastAPI"],
          },
          {
            layer: "AI Provider",
            recommended: "OpenAI API",
            rationale: "Structured resume generation.",
            source: "client_specified",
            quote: "AI resume builder",
            alternatives: ["Gemini API"],
          },
        ],
        designDirection: {
          status: "open_decision",
          clientPreferences: [],
          proposedDirection: {
            mood: "Clean",
            colors: "Neutral slate with indigo accent",
            typography: "Sans-serif",
            layout: "Single-page form and preview",
            spacing: "4px/8px grid",
          },
          rationale: "No brand preferences specified.",
        },
        engineeringPractices: [
          {
            practice: "Secret handling",
            rationale: "Protect AI API keys in env vars.",
            appliesToPhase: "Environment setup",
          },
        ],
        steps: [
          {
            id: "step_1",
            phase: "Setup",
            title: "Initialize Python environment",
            whatToDo: "Create a virtual environment and add requirements.",
            whyNecessary: "Isolates dependencies.",
            toolsAndTech: ["Python"],
            origin: "prerequisite",
            linkedRequirementIds: [],
            dependencies: [],
            expectedOutput: "Working Python virtualenv",
            completionCriteria: "Imports succeed",
            recommendedTests: ["Smoke import test"],
            risksOrDecisions: [],
            blockedByPendingDecision: false,
            optimisticHours: 1,
            mostLikelyHours: 2,
            pessimisticHours: 3,
          },
          {
            id: "step_2",
            phase: "Core",
            title: "Timeline and Scope Alignment",
            whatToDo: "Align on 24 hours.",
            whyNecessary: "Keep schedule tight.",
            toolsAndTech: [],
            origin: "requirement",
            linkedRequirementIds: ["req_deadline"],
            dependencies: ["step_1"],
            expectedOutput: "Aligned scope",
            completionCriteria: "Signed off",
            recommendedTests: [],
            risksOrDecisions: [],
            blockedByPendingDecision: false,
            optimisticHours: 2,
            mostLikelyHours: 4,
            pessimisticHours: 6,
          },
        ],
      },
      originalRequest: RESUME_REQUEST,
      modelUsed: "gemini-3.5-flash-lite",
      allowedConfirmedIds: new Set<string>(), // no verified build features yet
      baselineRequirementHashes: {},
    });

    const pythonEntry = plan.techStack.find((t) => t.recommended === "Python");
    const streamlitEntry = plan.techStack.find((t) => t.recommended === "Streamlit");
    const openaiEntry = plan.techStack.find((t) => t.recommended === "OpenAI API");

    expect(pythonEntry?.source).toBe("client_specified");
    expect(pythonEntry?.approvalStatus).toBe("client_specified");
    expect(pythonEntry?.quoteVerified).toBe(true);
    expect(pythonEntry?.quote).toContain("Python");

    expect(streamlitEntry?.source).toBe("ai_proposed");
    expect(streamlitEntry?.approvalStatus).toBe("pending_approval");
    expect(streamlitEntry?.quote).toBeUndefined();

    expect(openaiEntry?.source).toBe("ai_proposed");
    expect(openaiEntry?.approvalStatus).toBe("pending_approval");
    expect(openaiEntry?.quote).toBeUndefined();

    // Constraint-linked requirement task must be stripped of invalid link & marked recommendation
    const step2 = plan.steps.find((s) => s.id === "step_2");
    expect(step2?.linkedRequirementIds).toEqual([]);
    expect(step2?.origin).toBe("recommendation");
  });

  it("excludes constraints and technology preferences from build-scope estimation", async () => {
    const analysis = makeResumeAnalysis();
    expect(filterVerifiedConfirmedRequirements(analysis.confirmedRequirements)).toEqual([]);

    await expect(
      generatePreliminaryEstimate({
        projectTitle: analysis.projectTitle,
        summary: analysis.summary,
        confirmedRequirements: analysis.confirmedRequirements,
        deliverables: analysis.deliverables.map((d) => ({
          id: d.id,
          title: d.title,
          description: d.description,
          status: d.status,
          linkedRequirementIds: d.linkedRequirementIds,
        })),
      })
    ).rejects.toThrow(InsufficientScopeError);

    const validated = normalizeAndValidateEstimateTasks(
      [
        {
          id: "t_align",
          name: "Timeline and Scope Alignment",
          description: "Establish the 24-hour delivery framework.",
          linkedRequirementIds: ["req_app"],
          optimisticHours: 2,
          mostLikelyHours: 4,
          pessimisticHours: 6,
          assumptions: [],
          dependencies: [],
        },
        {
          id: "t_build",
          name: "Build resume generator form",
          description: "Implement input form and generated output preview.",
          linkedRequirementIds: ["req_app"],
          optimisticHours: 3,
          mostLikelyHours: 5,
          pessimisticHours: 8,
          assumptions: ["Web UI approved"],
          dependencies: [],
        },
      ],
      new Set(["req_app"])
    );
    expect(validated.tasks.map((t) => t.id)).toEqual(["t_build"]);
    expect(validated.rejectedCount).toBe(1);
  });

  it("excludes constraint-only tasks when syncing an estimate from the execution plan", () => {
    const plan: ProjectExecutionPlan = {
      id: "plan_1",
      generatedAt: "2026-12-31T15:00:00.000Z",
      modelUsed: "gemini-3.5-flash-lite",
      projectType: "AI Resume Builder",
      overview: "Python prototype.",
      techStack: [],
      designDirection: {
        status: "open_decision",
        clientPreferences: [],
        proposedDirection: {
          mood: "Minimal",
          colors: "Neutral",
          typography: "Sans",
          layout: "Simple",
          spacing: "4px",
        },
        rationale: "None specified.",
        approvalStatus: "pending_approval",
      },
      engineeringPractices: [],
      steps: [
        {
          id: "s_timeline",
          stepNumber: 1,
          phase: "Planning",
          title: "Timeline and Scope Alignment",
          whatToDo: "Review deadline.",
          whyNecessary: "Keep scope tight.",
          toolsAndTech: [],
          origin: "requirement",
          linkedRequirementIds: ["req_deadline"],
          dependencies: [],
          expectedOutput: "Aligned notes",
          completionCriteria: "Reviewed",
          recommendedTests: [],
          risksOrDecisions: [],
          blockedByPendingDecision: false,
          status: "not_started",
          optimisticHours: 2,
          mostLikelyHours: 4,
          pessimisticHours: 6,
        },
        {
          id: "s_feature",
          stepNumber: 2,
          phase: "Core",
          title: "Implement resume generation",
          whatToDo: "Build prompt pipeline.",
          whyNecessary: "Core feature.",
          toolsAndTech: ["Python"],
          origin: "requirement",
          linkedRequirementIds: ["req_feat"],
          dependencies: [],
          expectedOutput: "Working generator",
          completionCriteria: "Produces structured resume",
          recommendedTests: [],
          risksOrDecisions: [],
          blockedByPendingDecision: false,
          status: "not_started",
          optimisticHours: 3,
          mostLikelyHours: 5,
          pessimisticHours: 7,
        },
      ],
      baselineConfirmedIds: ["req_feat"],
      baselineRequirementHashes: {},
      isStale: false,
    };

    const est = buildEstimateFromExecutionPlan(plan, null, new Set(["req_feat"]));
    expect(est.tasks.map((t) => t.id)).toEqual(["s_feature"]);
    expect(est.hourlyRate).toBeNull();
  });

  it("renders 'What are we agreeing to build?' keeping constraints separate from Included scope", async () => {
    const user = userEvent.setup();
    const analysis = makeResumeAnalysis();
    const buildReq = makeReq({
      id: "req_export",
      title: "PDF Resume Download",
      statement: "Export the generated resume as a PDF.",
      kind: "feature",
    });
    analysis.confirmedRequirements.push(buildReq);

    const onDecision = vi.fn();
    render(
      <ScopeConfirmationPanel
        analysis={analysis}
        approvals={{}}
        onSetDecision={onDecision}
      />
    );

    expect(
      screen.getByRole("heading", { name: "What are we agreeing to build?" })
    ).toBeInTheDocument();
    expect(screen.getByText("0 of 1 included")).toBeInTheDocument();

    // Included section shows only build feature, NOT 24-Hour Timeline or Python
    const includedSection = screen.getByRole("heading", { name: /Include in this project/i }).closest("div")!.parentElement!;
    expect(within(includedSection).getByText("PDF Resume Download")).toBeInTheDocument();
    expect(within(includedSection).queryByText("24-Hour Timeline")).toBeNull();
    expect(within(includedSection).queryByText("Python Technology Stack")).toBeNull();

    // Constraints section shows deadline & Python separately (by kind + statement)
    expect(screen.getByText("Complete the project in 24 hours.")).toBeInTheDocument();
    expect(screen.getByText("Use Python for development.")).toBeInTheDocument();

    // Include button works
    await user.click(within(includedSection).getByRole("button", { name: "Include" }));
    expect(onDecision).toHaveBeenCalledWith("req_export", "included");
  });

  it("shows honest incomplete message when only constraints exist, and empty rate/collapsed PERT when build scope exists", async () => {
    const user = userEvent.setup();
    const analysis = makeResumeAnalysis();
    const { rerender } = render(
      <PreliminaryEstimate
        analysis={analysis}
        estimate={null}
        onChange={vi.fn()}
      />
    );
    expect(
      screen.getByText(/Estimate incomplete — insufficient confirmed build scope/i)
    ).toBeInTheDocument();

    const withBuildFeature = makeResumeAnalysis();
    withBuildFeature.confirmedRequirements.push(
      makeReq({
        id: "req_export",
        title: "PDF Resume Download",
        statement: "Export generated resume as PDF.",
        kind: "feature",
      })
    );
    const estimate: ProjectEstimate = {
      id: "est_1",
      generatedAt: "2026-12-31T15:00:00.000Z",
      modelUsed: "gemini-3.5-flash-lite",
      tasks: [
        {
          id: "t_1",
          name: "Build PDF resume export",
          description: "Render generated resume into downloadable PDF.",
          linkedRequirementIds: ["req_export"],
          optimisticHours: 4,
          mostLikelyHours: 6,
          pessimisticHours: 8,
          assumptions: ["Python chosen"],
          dependencies: [],
        },
      ],
      hourlyRate: null,
      currency: "INR",
      contingencyPercent: 15,
      externalExpenses: [],
      baselineConfirmedIds: ["req_export"],
      baselineRequirementHashes: {},
      isStale: false,
    };

    rerender(
      <PreliminaryEstimate
        analysis={withBuildFeature}
        estimate={estimate}
        onChange={vi.fn()}
      />
    );

    expect(
      screen.getByText(/Enter your hourly rate to calculate project pricing/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/6 person-hours/i)).toBeInTheDocument();
    // Breakdown formula collapsed by default
    expect(screen.queryByText(/E = \(O \+ 4M \+ P\) \/ 6/i)).toBeNull();
    await user.click(
      screen.getByRole("button", { name: /View task breakdown and calculations/i })
    );
    expect(screen.getByText(/E = \(O \+ 4M \+ P\) \/ 6/i)).toBeInTheDocument();
    // Per-task O/M/P & assumptions stay hidden behind Details
    expect(screen.queryByLabelText(/Edit task name/i)).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Details$/i }));
    expect(screen.getByLabelText(/Edit task name/i)).toBeInTheDocument();
  });

  it("renders 'How to build this project' with collapsed details and provenance labels", async () => {
    const user = userEvent.setup();
    const analysis = makeResumeAnalysis();
    const plan: ProjectExecutionPlan = {
      id: "plan_resume",
      generatedAt: "2026-12-31T15:00:00.000Z",
      modelUsed: "gemini-3.5-flash-lite",
      projectType: "AI Resume Builder",
      overview: "Build a focused Python prototype.",
      techStack: [
        {
          id: "tech_1",
          layer: "Language",
          recommended: "Python",
          rationale: "Client specified.",
          source: "client_specified",
          quote: "using Python",
          quoteVerified: true,
          alternatives: [],
          approvalStatus: "client_specified",
        },
        {
          id: "tech_2",
          layer: "Web framework",
          recommended: "Streamlit",
          rationale: "Fast UI.",
          source: "ai_proposed",
          alternatives: ["Flask"],
          approvalStatus: "pending_approval",
        },
      ],
      designDirection: {
        status: "open_decision",
        clientPreferences: [],
        proposedDirection: {
          mood: "Clean",
          colors: "Neutral white and indigo",
          typography: "Sans-serif",
          layout: "Two-column form and preview",
          spacing: "4px/8px grid",
        },
        rationale: "No brand direction supplied.",
        approvalStatus: "pending_approval",
      },
      engineeringPractices: [],
      steps: [
        {
          id: "step_1",
          stepNumber: 1,
          phase: "Setup",
          title: "Set up Python environment",
          whatToDo: "Create venv and install dependencies.",
          whyNecessary: "Isolates project packages.",
          toolsAndTech: ["Python"],
          origin: "prerequisite",
          linkedRequirementIds: [],
          dependencies: [],
          expectedOutput: "Working virtual environment",
          completionCriteria: "Packages import cleanly",
          recommendedTests: ["Verify Python version"],
          risksOrDecisions: ["Framework still pending"],
          blockedByPendingDecision: false,
          status: "not_started",
          optimisticHours: 1,
          mostLikelyHours: 2,
          pessimisticHours: 3,
        },
      ],
      baselineConfirmedIds: [],
      baselineRequirementHashes: {},
      isStale: false,
    };

    render(
      <ProjectExecutionPlanPanel
        analysis={analysis}
        plan={plan}
        onChange={vi.fn()}
      />
    );

    expect(
      screen.getByRole("heading", { name: "How to build this project" })
    ).toBeInTheDocument();
    expect(screen.getByText("Start here")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByText(/No direct client quotation/i)).toBeInTheDocument();
    expect(screen.getByText(/Isolates project packages\./i)).toBeInTheDocument();
    expect(screen.queryByText(/Packages import cleanly/i)).toBeNull();
    await user.click(screen.getByRole("button", { name: /View details/i }));
    expect(screen.getByText(/Packages import cleanly/i)).toBeInTheDocument();
  });

  it("renders Step 6 build guide heading and separates constraints in copied brief", async () => {
    const user = userEvent.setup();
    const analysis = makeResumeAnalysis();
    const brief = formatCompleteBrief(analysis);
    expect(brief).toContain("YOUR PROJECT BUILD GUIDE & FINAL BRIEF");
    expect(brief).toContain("Confirmed — Build Scope Features & Deliverables (0)");
    expect(brief).toContain("Confirmed — Project Constraints & Preferences (2)");

    render(<AnalysisResults analysis={analysis} onChange={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: /Export/i }));
    expect(
      screen.getByRole("heading", { name: /Download your Project Build Guide/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Preview guide/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Copy complete guide/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Download complete PDF/i })
    ).toBeInTheDocument();
  });
});
