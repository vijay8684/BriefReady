import "server-only";
import type {
  DesignDirectionRecommendation,
  ExecutionStepItem,
  ProjectExecutionPlan,
  TechStackRecommendation,
} from "@/features/execution-plan/types/plan";
import {
  generateStructuredJson,
  type StructuredGenerationOptions,
  type StructuredGenerationResult,
} from "@/server/ai/gemini-client";
import {
  EXECUTION_PLAN_JSON_SCHEMA,
  EXECUTION_PLAN_SYSTEM_INSTRUCTION,
  buildExecutionPlanPrompt,
} from "@/server/ai/prompts/execution-plan";
import {
  rawGeminiExecutionPlanSchema,
  type GenerateExecutionPlanRequest,
  type RawGeminiExecutionPlan,
} from "@/lib/schemas/execution-plan";
import { filterVerifiedConfirmedRequirements } from "@/server/estimation/generate-estimate";
import { verifyQuotation } from "@/server/evidence/verify-quotation";
import { parseModelJson, ValidationError } from "@/server/validation/analysis-validator";
import { computeRequirementFingerprint, round2, validateTaskHours } from "@/lib/utils/pert";
import { createId } from "@/lib/utils/id";
import {
  inferRequirementKind,
  isConstraintOrPreferenceKind,
} from "@/lib/utils/requirement-kind";

/**
 * Normalizes and strictly validates a raw Gemini execution plan:
 * - Verifies verbatim quotes for any item marked "client_specified" — if not matched
 *   in originalRequest, demotes it cleanly to "ai_proposed" / "pending_approval".
 * - Ensures requirement-origin steps link ONLY to real verified Confirmed requirement IDs.
 * - Cleans self-dependencies and unknown dependency IDs, keeping dependency ordering safe.
 * - Marks tasks blocked by pending decisions as status="blocked".
 */
const KNOWN_TECH_NAMES: Array<{ label: string; pattern: RegExp }> = [
  { label: "Python", pattern: /\bpython\b/i },
  { label: "Streamlit", pattern: /\bstreamlit\b/i },
  { label: "Flask", pattern: /\bflask\b/i },
  { label: "FastAPI", pattern: /\bfastapi\b/i },
  { label: "Django", pattern: /\bdjango\b/i },
  { label: "Gradio", pattern: /\bgradio\b/i },
  { label: "OpenAI", pattern: /\bopenai\b/i },
  { label: "Anthropic", pattern: /\banthropic\b/i },
  { label: "Claude", pattern: /\bclaude\b/i },
  { label: "Gemini", pattern: /\bgemini\b/i },
  { label: "LangChain", pattern: /\blangchain\b/i },
  { label: "Next.js", pattern: /\bnext\.?js\b/i },
  { label: "React", pattern: /\breact\b/i },
  { label: "Vue", pattern: /\bvue(?:\.?js)?\b/i },
  { label: "Angular", pattern: /\bangular\b/i },
  { label: "Svelte", pattern: /\bsvelte(?:kit)?\b/i },
  { label: "Tailwind CSS", pattern: /\btailwind(?:\s*css)?\b/i },
  { label: "Node.js", pattern: /\bnode\.?js\b/i },
  { label: "Express", pattern: /\bexpress(?:\.?js)?\b/i },
  { label: "TypeScript", pattern: /\btypescript\b/i },
  { label: "JavaScript", pattern: /\bjavascript\b/i },
  { label: "PostgreSQL", pattern: /\bpostgres(?:ql)?\b/i },
  { label: "MySQL", pattern: /\bmysql\b/i },
  { label: "MongoDB", pattern: /\bmongo(?:db)?\b/i },
  { label: "SQLite", pattern: /\bsqlite\b/i },
  { label: "Supabase", pattern: /\bsupabase\b/i },
  { label: "Firebase", pattern: /\bfirebase\b/i },
  { label: "Redis", pattern: /\bredis\b/i },
  { label: "Stripe", pattern: /\bstripe\b/i },
  { label: "Razorpay", pattern: /\brazorpay\b/i },
  { label: "Vercel", pattern: /\bvercel\b/i },
  { label: "Netlify", pattern: /\bnetlify\b/i },
  { label: "AWS", pattern: /\baws\b/i },
  { label: "WordPress", pattern: /\bwordpress\b/i },
];

/**
 * Enforces strict single-technology provenance so AI-added frameworks or
 * providers (e.g., Streamlit, OpenAI) are NEVER bundled under a client quote
 * that only mentioned "Python".
 */
function splitAndVerifyTechStackItem(
  item: RawGeminiExecutionPlan["techStack"][number],
  originalRequest: string,
  nextId: () => string
): TechStackRecommendation[] {
  const rawQuote = item.quote?.trim();
  const span = rawQuote ? verifyQuotation(originalRequest, rawQuote) : null;
  const mentionedInRecommended = KNOWN_TECH_NAMES.filter((t) =>
    t.pattern.test(item.recommended)
  );
  const clientMentioned = mentionedInRecommended.filter((t) =>
    t.pattern.test(originalRequest)
  );
  const aiAdded = mentionedInRecommended.filter(
    (t) => !t.pattern.test(originalRequest)
  );

  // Compound case like "Python with Streamlit": split cleanly into separate decisions!
  if (clientMentioned.length > 0 && aiAdded.length > 0) {
    const results: TechStackRecommendation[] = [];

    for (const tech of clientMentioned) {
      const exactMatch = originalRequest.match(tech.pattern);
      const quoteText = span?.verified && tech.pattern.test(span.quote)
        ? span.quote
        : exactMatch?.[0];
      const verifiedSpan = quoteText ? verifyQuotation(originalRequest, quoteText) : null;
      results.push({
        id: nextId(),
        layer: item.layer.trim(),
        recommended: tech.label,
        rationale: "Explicitly specified by the client.",
        source: verifiedSpan?.verified ? "client_specified" : "ai_proposed",
        quote: verifiedSpan?.verified ? verifiedSpan.quote : undefined,
        quoteVerified: verifiedSpan?.verified,
        alternatives: [],
        approvalStatus: verifiedSpan?.verified ? "client_specified" : "pending_approval",
      });
    }

    for (const tech of aiAdded) {
      results.push({
        id: nextId(),
        layer: "Framework / Tool",
        recommended: tech.label,
        rationale: item.rationale.trim(),
        source: "ai_proposed",
        quote: undefined,
        quoteVerified: undefined,
        alternatives: item.alternatives.filter(Boolean),
        approvalStatus: "pending_approval",
      });
    }

    return results;
  }

  // Single unmentioned technology (e.g., "OpenAI" or "Streamlit") can NEVER be client_specified
  if (aiAdded.length > 0 && clientMentioned.length === 0) {
    return [
      {
        id: nextId(),
        layer: item.layer.trim(),
        recommended: item.recommended.trim(),
        rationale: item.rationale.trim(),
        source: "ai_proposed",
        quote: undefined,
        quoteVerified: undefined,
        alternatives: item.alternatives.filter(Boolean),
        approvalStatus: "pending_approval",
      },
    ];
  }

  // If no known token list matched, still verify the verbatim quote exists AND matches recommended words
  const isTrulyClientSpecified =
    item.source === "client_specified" &&
    Boolean(span?.verified) &&
    (clientMentioned.length > 0 ||
      item.recommended
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3)
        .some((w) => (span?.quote ?? "").toLowerCase().includes(w)));

  return [
    {
      id: nextId(),
      layer: item.layer.trim(),
      recommended: item.recommended.trim(),
      rationale: item.rationale.trim(),
      source: isTrulyClientSpecified ? "client_specified" : "ai_proposed",
      quote: isTrulyClientSpecified ? span?.quote : undefined,
      quoteVerified: isTrulyClientSpecified ? true : undefined,
      alternatives: item.alternatives.filter(Boolean),
      approvalStatus: isTrulyClientSpecified ? "client_specified" : "pending_approval",
    },
  ];
}

export function normalizeExecutionPlan(input: {
  raw: RawGeminiExecutionPlan;
  originalRequest: string;
  modelUsed: string;
  allowedConfirmedIds: Set<string>;
  baselineRequirementHashes: Record<string, string>;
}): ProjectExecutionPlan {
  const { raw, originalRequest, modelUsed, allowedConfirmedIds, baselineRequirementHashes } = input;

  // 1. Validate tech stack source honesty (never bundle AI additions under client quotes!)
  let techSeq = 1;
  const nextTechId = () => `tech_${techSeq++}`;
  const techStack: TechStackRecommendation[] = raw.techStack.flatMap((item) =>
    splitAndVerifyTechStackItem(item, originalRequest, nextTechId)
  );

  // 2. Validate design preferences honesty
  const verifiedPrefs = raw.designDirection.clientPreferences
    .map((pref) => {
      const rawQuote = pref.quote?.trim();
      const span = rawQuote ? verifyQuotation(originalRequest, rawQuote) : null;
      return {
        aspect: pref.aspect.trim(),
        value: pref.value.trim(),
        quote: span?.verified ? span.quote : rawQuote,
        quoteVerified: span ? span.verified : false,
      };
    })
    .filter((pref) => pref.quoteVerified);

  const designDirection: DesignDirectionRecommendation = {
    status:
      raw.designDirection.status === "client_specified" && verifiedPrefs.length > 0
        ? "client_specified"
        : "open_decision",
    clientPreferences: verifiedPrefs,
    proposedDirection: raw.designDirection.proposedDirection,
    rationale: raw.designDirection.rationale.trim(),
    approvalStatus:
      raw.designDirection.status === "client_specified" && verifiedPrefs.length > 0
        ? "client_specified"
        : "pending_approval",
  };

  // 3. Validate steps, task IDs, requirement traceability, and PERT hour hints
  const seenIds = new Set<string>();
  const preliminarySteps: ExecutionStepItem[] = [];

  for (const step of raw.steps) {
    let id = step.id.trim().replace(/[^A-Za-z0-9_-]/g, "") || `task_${preliminarySteps.length + 1}`;
    if (seenIds.has(id)) {
      id = `task_${preliminarySteps.length + 1}`;
    }
    seenIds.add(id);

    const validLinks = Array.from(
      new Set(
        step.linkedRequirementIds
          .map((reqId) => reqId.trim())
          .filter((reqId) => allowedConfirmedIds.has(reqId))
      )
    );

    // Requirement-origin tasks must reference at least one real verified Confirmed requirement.
    // Otherwise reclassify honestly as "recommendation" awaiting approval.
    const origin =
      step.origin === "requirement" && validLinks.length === 0
        ? "recommendation"
        : step.origin;

    let o = step.optimisticHours !== undefined ? round2(step.optimisticHours) : undefined;
    let m = step.mostLikelyHours !== undefined ? round2(step.mostLikelyHours) : undefined;
    let p = step.pessimisticHours !== undefined ? round2(step.pessimisticHours) : undefined;
    if (o !== undefined && m !== undefined && p !== undefined && validateTaskHours(o, m, p)) {
      o = undefined;
      m = undefined;
      p = undefined;
    }

    preliminarySteps.push({
      id,
      stepNumber: preliminarySteps.length + 1,
      phase: step.phase.trim(),
      title: step.title.trim(),
      whatToDo: step.whatToDo.trim(),
      whyNecessary: step.whyNecessary.trim(),
      toolsAndTech: step.toolsAndTech.filter(Boolean),
      origin,
      linkedRequirementIds: validLinks,
      dependencies: step.dependencies.map((d) => d.trim()).filter(Boolean),
      expectedOutput: step.expectedOutput.trim(),
      completionCriteria: step.completionCriteria.trim(),
      recommendedTests: step.recommendedTests.filter(Boolean),
      risksOrDecisions: step.risksOrDecisions.filter(Boolean),
      blockedByPendingDecision: step.blockedByPendingDecision,
      status: step.blockedByPendingDecision ? "blocked" : "not_started",
      optimisticHours: o,
      mostLikelyHours: m,
      pessimisticHours: p,
    });
  }

  // Clean dependencies so they only reference real prior step IDs (prevents cycles & broken links)
  const priorIds = new Set<string>();
  const steps: ExecutionStepItem[] = preliminarySteps.map((step, idx) => {
    const cleanDeps = Array.from(new Set(step.dependencies)).filter(
      (depId) => depId !== step.id && priorIds.has(depId)
    );
    priorIds.add(step.id);
    return {
      ...step,
      stepNumber: idx + 1,
      dependencies: cleanDeps,
    };
  });

  return {
    id: createId("plan"),
    generatedAt: new Date().toISOString(),
    modelUsed,
    projectType: raw.projectType.trim(),
    overview: raw.overview.trim(),
    techStack,
    designDirection,
    engineeringPractices: raw.engineeringPractices,
    steps,
    baselineConfirmedIds: Array.from(allowedConfirmedIds),
    baselineRequirementHashes,
    isStale: false,
  };
}

export interface GenerateExecutionPlanDeps {
  generateJson?: (
    options: StructuredGenerationOptions
  ) => Promise<StructuredGenerationResult>;
}

export async function generateProjectExecutionPlan(
  input: GenerateExecutionPlanRequest,
  deps: GenerateExecutionPlanDeps = {}
): Promise<ProjectExecutionPlan> {
  const verifiedConfirmed = filterVerifiedConfirmedRequirements(
    input.confirmedRequirements
  );
  const constraintsAndPreferences = input.confirmedRequirements
    .filter(
      (r) =>
        r.classification === "confirmed" &&
        !r.evidenceStale &&
        r.evidence.sourceSpan.verified &&
        r.evidence.semanticSupport.status === "supported" &&
        isConstraintOrPreferenceKind(inferRequirementKind(r))
    )
    .map((r) => ({
      id: r.id,
      title: r.title,
      statement: r.statement,
      category: r.category,
      kind: inferRequirementKind(r),
    }));

  const allowedConfirmedIds = new Set(verifiedConfirmed.map((r) => r.id));
  const baselineRequirementHashes: Record<string, string> = {};
  for (const req of verifiedConfirmed) {
    baselineRequirementHashes[req.id] = computeRequirementFingerprint(req);
  }

  const generateJson = deps.generateJson ?? generateStructuredJson;
  const response = await generateJson({
    systemInstruction: EXECUTION_PLAN_SYSTEM_INSTRUCTION,
    input: buildExecutionPlanPrompt({
      projectTitle: input.projectTitle,
      summary: input.summary,
      originalRequest: input.originalRequest,
      confirmedRequirements: verifiedConfirmed.map((r) => ({
        id: r.id,
        title: r.title,
        statement: r.statement,
        category: r.category,
      })),
      constraintsAndPreferences,
      unclearRequirements: input.unclearRequirements.map((r) => ({
        id: r.id,
        title: r.title,
        statement: r.statement,
      })),
      missingDecisions: input.missingDecisions,
      deliverables: input.deliverables.map((d) => ({
        id: d.id,
        title: d.title,
        status: d.status,
        linkedRequirementIds: d.linkedRequirementIds,
      })),
    }),
    schema: EXECUTION_PLAN_JSON_SCHEMA,
    temperature: 0.15,
    stage: "primary",
    timeoutMs: 30000,
  });

  const parsed = parseModelJson(response.text);
  const validated = rawGeminiExecutionPlanSchema.safeParse(parsed);
  if (!validated.success) {
    throw new ValidationError(
      "AI_RESPONSE_INVALID",
      "The execution plan model returned an unexpected response structure."
    );
  }

  return normalizeExecutionPlan({
    raw: validated.data,
    originalRequest: input.originalRequest,
    modelUsed: response.model,
    allowedConfirmedIds,
    baselineRequirementHashes,
  });
}
