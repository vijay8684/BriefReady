import type {
  BriefAnalysisResult,
  ClientQuestionItem,
  ContradictionItem,
  DeliverableItem,
  MissingDecisionItem,
  RequirementItem,
} from "@/types";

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

export function formatCompleteBrief(analysis: BriefAnalysisResult): string {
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
    formatClientQuestionsSection(analysis.clientQuestions),
    "",
    "---",
    "",
    "Original Client Request",
    analysis.originalRequest
  );

  return sections.join("\n");
}
