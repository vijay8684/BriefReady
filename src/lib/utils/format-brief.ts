import type {
  BriefAnalysisResult,
  ClientQuestionItem,
  ClientResponsePayload,
  ContradictionItem,
  DeliverableItem,
  MissingDecisionItem,
  OwnerShareStatus,
  ProjectEstimate,
  RequirementItem,
} from "@/types";
import type {
  ProjectExecutionPlan,
  ScopeApprovalRecord,
} from "@/features/execution-plan/types/plan";
import { calculateEstimateSummary, formatMoney } from "@/lib/utils/pert";

export function formatRequirementsSection(
  heading: string,
  items: RequirementItem[]
): string {
  if (items.length === 0) {
    return `${heading}\n- None identified.`;
  }
  const lines = items.map((item, idx) => {
    const parts = [
      `${idx + 1}. ${item.title} [${item.category}]`,
      `   Statement: ${item.statement}`,
    ];
    if (item.evidenceStale) {
      parts.push(`   Evidence status: Edited — evidence review required`);
      if (item.originalStatement && item.originalStatement !== item.statement) {
        parts.push(`   Original AI statement: ${item.originalStatement}`);
      }
      parts.push(`   Original evidence quote (pre-edit): "${item.evidence.quote}"`);
    } else {
      parts.push(`   Evidence quote: "${item.evidence.quote}"`);
      if (
        item.evidence.semanticSupport.checkedBy === "heuristic_fallback" &&
        item.evidence.semanticSupport.status !== "unsupported"
      ) {
        parts.push(`   Semantic check: Not independently verified`);
      } else if (item.evidence.semanticSupport.status === "unsupported") {
        parts.push(`   Semantic check: Semantically unsupported`);
      }
    }
    if (item.manualDecision === "accepted") {
      parts.push(`   Manual user decision: Accepted (separate from evidence verification)`);
    }
    if (item.clarificationNeeded) {
      parts.push(`   Clarification needed: ${item.clarificationNeeded}`);
    }
    if (item.downgradeReason) {
      parts.push(`   Verification note: ${item.downgradeReason}`);
    }
    return parts.join("\n");
  });
  return `${heading}\n${lines.join("\n\n")}`;
}

export function formatMissingDecisionsSection(items: MissingDecisionItem[]): string {
  const heading = `Missing Decisions (${items.length})`;
  if (items.length === 0) {
    return `${heading}\n- None identified.`;
  }
  const lines = items.map(
    (item, idx) =>
      `${idx + 1}. ${item.topic} [${item.impact.toUpperCase()} impact · ${item.category}]\n   Absent decision: ${item.description}\n   Why it matters: ${item.whyItMatters}`
  );
  return `${heading}\n${lines.join("\n\n")}`;
}

export function formatContradictionsSection(items: ContradictionItem[]): string {
  const heading = `Potential Contradictions (${items.length})`;
  if (items.length === 0) {
    return `${heading}\n- None detected.`;
  }
  const lines = items.map(
    (item, idx) =>
      `${idx + 1}. ${item.topic}\n   Issue: ${item.explanation}\n   Statement A: "${item.statementA.quote}"\n   Statement B: "${item.statementB.quote}"`
  );
  return `${heading}\n${lines.join("\n\n")}`;
}

export function formatDeliverablesSection(items: DeliverableItem[]): string {
  const heading = `Deliverables Checklist (${items.length})`;
  if (items.length === 0) {
    return `${heading}\n- None identified.`;
  }
  const lines = items.map((item) => {
    const mark = item.completed ? "[x]" : "[ ]";
    const statusLabel = item.status === "conditional" ? " (conditional)" : "";
    return `- ${mark} ${item.title}${statusLabel}: ${item.description}`;
  });
  return `${heading}\n${lines.join("\n")}`;
}

export function formatClientQuestionsSection(items: ClientQuestionItem[]): string {
  const heading = `Prioritised Client Questions (${items.length})`;
  if (items.length === 0) {
    return `${heading}\n- None generated.`;
  }
  const lines = items.map((item, idx) => {
    const blockingTag = item.blocking ? " · Blocking" : "";
    return `${idx + 1}. [${item.priority.toUpperCase()}${blockingTag}] ${item.question}\n   Why ask: ${item.rationale}`;
  });
  return `${heading}\n${lines.join("\n\n")}`;
}

export function formatClientResponsesSection(
  shareStatus: OwnerShareStatus | null | undefined,
  questions: ClientQuestionItem[]
): string {
  const responseEvents = (shareStatus?.events ?? []).filter(
    (e) => e.eventType === "client_response"
  );
  if (responseEvents.length === 0) return "";
  const qMap = new Map(questions.map((q) => [q.id, q.question]));
  const lines = responseEvents.map((ev, idx) => {
    const p = ev.payload as unknown as ClientResponsePayload;
    const parts = [
      `Submission #${idx + 1} (${new Date(ev.createdAt).toLocaleString()})${p.respondentName ? ` — ${p.respondentName}` : ""}`,
    ];
    for (const qa of p.questionAnswers ?? []) {
      parts.push(`   Q: ${qMap.get(qa.questionId) ?? qa.questionId}\n   A: ${qa.answer}`);
    }
    for (const rf of p.requirementFeedback ?? []) {
      parts.push(
        `   Feedback [${rf.requirementId}]: ${rf.feedback}${rf.note ? ` — ${rf.note}` : ""}`
      );
    }
    if (p.additionalNote) {
      parts.push(`   Note: ${p.additionalNote}`);
    }
    return parts.join("\n");
  });
  return `Client Clarification Responses (not yet merged into verified scope)\n${lines.join("\n\n")}`;
}

export function formatEstimateSection(estimate: ProjectEstimate): string {
  const summary = calculateEstimateSummary({
    tasks: estimate.tasks,
    hourlyRate: estimate.hourlyRate,
    contingencyPercent: estimate.contingencyPercent,
    externalExpenses: estimate.externalExpenses,
  });
  const lines = [
    `Preliminary Project Estimate (AI-suggested — review before sharing)`,
  ];
  if (estimate.isStale) {
    lines.push(
      `WARNING: Estimate requires review — ${estimate.staleReason ?? "linked Confirmed requirements changed."}`
    );
  }
  lines.push(
    `Scope: Evidence-verified Confirmed requirements only (excludes Unclear and Missing items).`,
    ""
  );
  estimate.tasks.forEach((task, idx) => {
    const expected = summary.taskExpectedHours[task.id] ?? 0;
    lines.push(
      `${idx + 1}. ${task.name} [${task.linkedRequirementIds.join(", ")}] — O: ${task.optimisticHours}h, M: ${task.mostLikelyHours}h, P: ${task.pessimisticHours}h, E: ${expected}h`
    );
    if (task.assumptions.length > 0) {
      lines.push(`   Assumptions: ${task.assumptions.join("; ")}`);
    }
  });
  lines.push(
    "",
    `Total Effort (person-hours): O=${summary.totalOptimisticHours}h / E=${summary.totalExpectedHours}h / P=${summary.totalPessimisticHours}h`
  );
  if (
    estimate.hourlyRate !== null &&
    summary.expectedLabourCost !== null &&
    summary.contingencyAmount !== null &&
    summary.suggestedPlanningBudget !== null
  ) {
    lines.push(
      `Hourly Rate: ${formatMoney(estimate.hourlyRate, estimate.currency)}/hr`,
      `Expected Labour Cost: ${formatMoney(summary.expectedLabourCost, estimate.currency)}`,
      `Contingency (${estimate.contingencyPercent}%): ${formatMoney(summary.contingencyAmount, estimate.currency)}`,
      `Suggested Planning Budget: ${formatMoney(summary.suggestedPlanningBudget, estimate.currency)}`
    );
  }
  if (estimate.externalExpenses.length > 0) {
    lines.push(
      `External Expenses (separate): ${estimate.externalExpenses
        .map((e) => `${e.name}: ${formatMoney(e.amount, estimate.currency)}`)
        .join(", ")} (Total: ${formatMoney(summary.externalExpensesTotal, estimate.currency)})`
    );
  }
  return lines.join("\n");
}

export function formatExecutionPlanSection(plan: ProjectExecutionPlan): string {
  const lines = [
    `Project Execution Plan (${plan.projectType})`,
    plan.overview,
    "",
    "Technology Stack Recommendations:",
    ...plan.techStack.map(
      (t) =>
        `- ${t.layer}: ${t.recommended} [${t.approvalStatus}]${t.quote ? ` (Quote: "${t.quote}")` : ""}`
    ),
    "",
    `UI/UX & Theme Direction [${plan.designDirection.approvalStatus}]:`,
    `- Mood: ${plan.designDirection.proposedDirection.mood}`,
    `- Colours: ${plan.designDirection.proposedDirection.colors}`,
    `- Typography: ${plan.designDirection.proposedDirection.typography}`,
    `- Layout: ${plan.designDirection.proposedDirection.layout}`,
    "",
    "Development Sequence:",
    ...plan.steps.map((s) => {
      const deps = s.dependencies.length ? ` | Depends on: ${s.dependencies.join(", ")}` : "";
      const links = s.linkedRequirementIds.length ? ` | Reqs: ${s.linkedRequirementIds.join(", ")}` : "";
      return `${s.stepNumber}. [${s.status}] ${s.title} (${s.phase} · ${s.origin}${links}${deps})\n   Do: ${s.whatToDo}\n   Done when: ${s.completionCriteria}`;
    }),
  ];
  return lines.join("\n");
}

export function formatCompleteBrief(
  analysis: BriefAnalysisResult,
  extras?: {
    estimate?: ProjectEstimate | null;
    shareStatus?: OwnerShareStatus | null;
    executionPlan?: ProjectExecutionPlan | null;
    scopeApprovals?: Record<string, ScopeApprovalRecord>;
  }
): string {
  const sections = [
    `BRIEFREADY PROJECT BRIEF`,
    `Project: ${analysis.projectTitle}`,
    `Generated: ${new Date(analysis.analyzedAt).toLocaleString()}`,
    `Summary: ${analysis.summary}`,
    "",
    "---",
    "",
    formatRequirementsSection(
      `Confirmed Requirements (${analysis.confirmedRequirements.length})`,
      analysis.confirmedRequirements
    ),
    "",
    formatRequirementsSection(
      `Unclear Requirements (${analysis.unclearRequirements.length})`,
      analysis.unclearRequirements
    ),
    "",
    formatMissingDecisionsSection(analysis.missingDecisions),
  ];

  if (analysis.contradictions.length > 0) {
    sections.push("", formatContradictionsSection(analysis.contradictions));
  }

  sections.push(
    "",
    formatDeliverablesSection(analysis.deliverables),
    "",
    formatClientQuestionsSection(analysis.clientQuestions)
  );

  const responseText = formatClientResponsesSection(
    extras?.shareStatus,
    analysis.clientQuestions
  );
  if (responseText) {
    sections.push("", responseText);
  }

  if (extras?.executionPlan) {
    sections.push("", formatExecutionPlanSection(extras.executionPlan));
  }

  if (extras?.estimate) {
    sections.push("", formatEstimateSection(extras.estimate));
  }

  sections.push(
    "",
    "---",
    "",
    "Original Client Request",
    analysis.originalRequest
  );

  return sections.join("\n");
}
