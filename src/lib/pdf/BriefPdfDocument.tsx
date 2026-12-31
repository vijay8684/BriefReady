import React from "react";
import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type {
  BriefAnalysisResult,
  ClientResponsePayload,
  OwnerShareStatus,
  ProjectEstimate,
  RequirementItem,
} from "@/types";
import type {
  ProjectExecutionPlan,
  ScopeApprovalRecord,
} from "@/features/execution-plan/types/plan";
import { calculateEstimateSummary, formatMoney } from "@/lib/utils/pert";
import {
  REQUIREMENT_KIND_LABEL,
  inferRequirementKind,
  isBuildScopeKind,
} from "@/lib/utils/requirement-kind";

const COLORS = {
  ink: "#0F172A",
  secondary: "#475569",
  muted: "#64748B",
  border: "#E2E8F0",
  surface: "#F8FAFC",
  white: "#FFFFFF",
  accent: "#4F46E5",
  confirmed: "#16A34A",
  confirmedBg: "#F0FDF4",
  unclear: "#B45309",
  unclearBg: "#FFFBEB",
  missing: "#BE123C",
  missingBg: "#FFF1F2",
};

const styles = StyleSheet.create({
  page: {
    paddingTop: 40,
    paddingBottom: 48,
    paddingHorizontal: 40,
    fontFamily: "Helvetica",
    fontSize: 9.5,
    color: COLORS.ink,
    lineHeight: 1.45,
  },
  header: {
    borderBottomWidth: 1.5,
    borderBottomColor: COLORS.accent,
    paddingBottom: 12,
    marginBottom: 18,
  },
  brandRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  brand: {
    fontSize: 9,
    fontFamily: "Helvetica-Bold",
    color: COLORS.accent,
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  metaText: {
    fontSize: 8,
    color: COLORS.muted,
  },
  title: {
    fontSize: 18,
    fontFamily: "Helvetica-Bold",
    color: COLORS.ink,
    marginBottom: 4,
  },
  summary: {
    fontSize: 9.5,
    color: COLORS.secondary,
  },
  countsRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 16,
  },
  countBox: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 4,
    padding: 8,
    backgroundColor: COLORS.surface,
  },
  countValue: {
    fontSize: 13,
    fontFamily: "Helvetica-Bold",
    color: COLORS.ink,
  },
  countLabel: {
    fontSize: 7.5,
    color: COLORS.muted,
    marginTop: 1,
  },
  section: {
    marginBottom: 16,
  },
  sectionHeadingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingBottom: 4,
    marginBottom: 8,
  },
  sectionHeading: {
    fontSize: 11.5,
    fontFamily: "Helvetica-Bold",
    color: COLORS.ink,
  },
  sectionBadge: {
    fontSize: 7.5,
    fontFamily: "Helvetica-Bold",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 3,
    textTransform: "uppercase",
  },
  itemCard: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 4,
    padding: 9,
    marginBottom: 7,
    backgroundColor: COLORS.white,
  },
  itemHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
    marginBottom: 3,
  },
  itemTitle: {
    fontSize: 9.5,
    fontFamily: "Helvetica-Bold",
    color: COLORS.ink,
    flex: 1,
  },
  itemCategory: {
    fontSize: 7.5,
    color: COLORS.muted,
  },
  itemBody: {
    fontSize: 9,
    color: COLORS.secondary,
    marginBottom: 4,
  },
  quoteBox: {
    backgroundColor: COLORS.surface,
    borderLeftWidth: 2,
    borderLeftColor: COLORS.border,
    paddingVertical: 4,
    paddingHorizontal: 7,
    marginTop: 3,
  },
  quoteLabel: {
    fontSize: 7,
    fontFamily: "Helvetica-Bold",
    color: COLORS.muted,
    textTransform: "uppercase",
    marginBottom: 1,
  },
  quoteText: {
    fontSize: 8.5,
    fontFamily: "Helvetica-Oblique",
    color: COLORS.ink,
  },
  noteText: {
    fontSize: 8,
    color: COLORS.unclear,
    marginTop: 3,
  },
  emptyText: {
    fontSize: 8.5,
    color: COLORS.muted,
    fontFamily: "Helvetica-Oblique",
  },
  requestBox: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 4,
    padding: 10,
    backgroundColor: COLORS.surface,
  },
  requestText: {
    fontSize: 8.5,
    color: COLORS.secondary,
    lineHeight: 1.5,
  },
  deliverableRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    borderBottomWidth: 0.5,
    borderBottomColor: COLORS.border,
    paddingVertical: 5,
  },
  checkboxText: {
    fontSize: 9,
    fontFamily: "Helvetica-Bold",
    color: COLORS.accent,
    width: 14,
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: COLORS.border,
    paddingVertical: 4,
    gap: 6,
  },
  footer: {
    position: "absolute",
    bottom: 22,
    left: 40,
    right: 40,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7.5,
    color: COLORS.muted,
    borderTopWidth: 0.5,
    borderTopColor: COLORS.border,
    paddingTop: 6,
  },
});

function RequirementList({
  items,
  accentColor,
}: {
  items: RequirementItem[];
  accentColor: string;
}) {
  if (items.length === 0) {
    return <Text style={styles.emptyText}>None identified.</Text>;
  }
  return (
    <>
      {items.map((item) => (
        <View key={item.id} style={styles.itemCard} wrap={false}>
          <View style={styles.itemHeaderRow}>
            <Text style={styles.itemTitle}>{item.title}</Text>
            <Text style={styles.itemCategory}>
              {REQUIREMENT_KIND_LABEL[inferRequirementKind(item)]} · {item.category}
            </Text>
          </View>
          <Text style={styles.itemBody}>{item.statement}</Text>
          {item.evidenceStale ? (
            <Text style={styles.noteText}>
              Freelancer-edited — evidence review required
              {item.originalStatement && item.originalStatement !== item.statement
                ? ` (Original AI statement: ${item.originalStatement})`
                : ""}
            </Text>
          ) : null}
          {item.manualDecision === "accepted" ? (
            <Text style={{ fontSize: 8, color: COLORS.accent, marginBottom: 3 }}>
              Manual decision: accepted (separate from evidence verification)
            </Text>
          ) : null}
          <View style={{ ...styles.quoteBox, borderLeftColor: accentColor }}>
            <Text style={styles.quoteLabel}>
              {item.evidenceStale
                ? "Original Supporting Quotation (pre-edit — re-verify)"
                : "Supporting Quotation"}
              {item.evidence.sourceSpan.verified
                ? ` · ${item.evidenceStale ? "Original source matched" : "Verified"} (${item.evidence.sourceSpan.matchType})`
                : " · Unverified in source"}
              {!item.evidenceStale
                ? item.evidence.semanticSupport.checkedBy === "heuristic_fallback" &&
                  item.evidence.semanticSupport.status !== "unsupported"
                  ? " · Not independently verified"
                  : item.evidence.semanticSupport.status === "unsupported"
                    ? " · Semantically unsupported"
                    : ` · Semantic: ${item.evidence.semanticSupport.status}`
                : ""}
            </Text>
            <Text style={styles.quoteText}>&ldquo;{item.evidence.quote}&rdquo;</Text>
          </View>
          {item.clarificationNeeded ? (
            <Text style={styles.noteText}>
              Clarification needed: {item.clarificationNeeded}
            </Text>
          ) : null}
          {item.downgradeReason ? (
            <Text style={styles.noteText}>
              Verification note: {item.downgradeReason}
            </Text>
          ) : null}
        </View>
      ))}
    </>
  );
}

export interface BriefPdfDocumentProps {
  analysis: BriefAnalysisResult;
  estimate?: ProjectEstimate | null;
  shareStatus?: OwnerShareStatus | null;
  executionPlan?: ProjectExecutionPlan | null;
  scopeApprovals?: Record<string, ScopeApprovalRecord>;
}

export function BriefPdfDocument({
  analysis,
  estimate,
  shareStatus,
  executionPlan,
  scopeApprovals,
}: BriefPdfDocumentProps) {
  const generatedLabel = new Date(analysis.analyzedAt).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  const responseEvents = (shareStatus?.events ?? []).filter(
    (e) => e.eventType === "client_response"
  );
  const questionMap = new Map(
    analysis.clientQuestions.map((q) => [q.id, q.question])
  );
  const estSummary = estimate
    ? calculateEstimateSummary({
        tasks: estimate.tasks,
        hourlyRate: estimate.hourlyRate,
        contingencyPercent: estimate.contingencyPercent,
        externalExpenses: estimate.externalExpenses,
      })
    : null;

  const confirmedBuild = analysis.confirmedRequirements.filter((r) =>
    isBuildScopeKind(inferRequirementKind(r))
  );
  const confirmedConstraints = analysis.confirmedRequirements.filter(
    (r) => !isBuildScopeKind(inferRequirementKind(r))
  );

  return (
    <Document
      title={`${analysis.projectTitle} — Project Build Guide & Brief`}
      author="BriefReady"
      subject="Project Build Guide, Clarifications & Preliminary Estimate"
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <Text style={styles.brand}>Your Project Build Guide &amp; Final Brief</Text>
            <Text style={styles.metaText}>Generated {generatedLabel}</Text>
          </View>
          <Text style={styles.title}>{analysis.projectTitle}</Text>
          <Text style={styles.summary}>{analysis.summary}</Text>
        </View>

        <View style={styles.countsRow}>
          <View style={styles.countBox}>
            <Text style={{ ...styles.countValue, color: COLORS.confirmed }}>
              {analysis.confirmedRequirements.length}
            </Text>
            <Text style={styles.countLabel}>Confirmed</Text>
          </View>
          <View style={styles.countBox}>
            <Text style={{ ...styles.countValue, color: COLORS.unclear }}>
              {analysis.unclearRequirements.length}
            </Text>
            <Text style={styles.countLabel}>Unclear</Text>
          </View>
          <View style={styles.countBox}>
            <Text style={{ ...styles.countValue, color: COLORS.missing }}>
              {analysis.missingDecisions.length}
            </Text>
            <Text style={styles.countLabel}>Missing</Text>
          </View>
          <View style={styles.countBox}>
            <Text style={styles.countValue}>{analysis.deliverables.length}</Text>
            <Text style={styles.countLabel}>Deliverables</Text>
          </View>
          <View style={styles.countBox}>
            <Text style={{ ...styles.countValue, color: COLORS.accent }}>
              {analysis.clientQuestions.length}
            </Text>
            <Text style={styles.countLabel}>Questions</Text>
          </View>
        </View>

        {/* Confirmed */}
        <View style={styles.section}>
          <View style={styles.sectionHeadingRow}>
            <Text style={styles.sectionHeading}>
              1. Confirmed — Build Scope ({confirmedBuild.length})
            </Text>
            <Text
              style={{
                ...styles.sectionBadge,
                backgroundColor: COLORS.confirmedBg,
                color: COLORS.confirmed,
              }}
            >
              Evidence Verified
            </Text>
          </View>
          <RequirementList
            items={confirmedBuild}
            accentColor={COLORS.confirmed}
          />
          {confirmedConstraints.length > 0 ? (
            <View style={{ marginTop: 10 }}>
              <Text style={{ fontSize: 9, fontFamily: "Helvetica-Bold", marginBottom: 4, color: COLORS.ink }}>
                Project Constraints &amp; Preferences ({confirmedConstraints.length})
              </Text>
              <RequirementList
                items={confirmedConstraints}
                accentColor={COLORS.accent}
              />
            </View>
          ) : null}
        </View>

        {/* Unclear */}
        <View style={styles.section}>
          <View style={styles.sectionHeadingRow}>
            <Text style={styles.sectionHeading}>
              2. Unclear Requirements ({analysis.unclearRequirements.length})
            </Text>
            <Text
              style={{
                ...styles.sectionBadge,
                backgroundColor: COLORS.unclearBg,
                color: COLORS.unclear,
              }}
            >
              Needs Clarification
            </Text>
          </View>
          <RequirementList
            items={analysis.unclearRequirements}
            accentColor={COLORS.unclear}
          />
        </View>

        {/* Missing Decisions */}
        <View style={styles.section}>
          <View style={styles.sectionHeadingRow}>
            <Text style={styles.sectionHeading}>
              3. Missing Decisions ({analysis.missingDecisions.length})
            </Text>
            <Text
              style={{
                ...styles.sectionBadge,
                backgroundColor: COLORS.missingBg,
                color: COLORS.missing,
              }}
            >
              Not Specified
            </Text>
          </View>
          {analysis.missingDecisions.length === 0 ? (
            <Text style={styles.emptyText}>No missing decisions identified.</Text>
          ) : (
            analysis.missingDecisions.map((item) => (
              <View key={item.id} style={styles.itemCard} wrap={false}>
                <View style={styles.itemHeaderRow}>
                  <Text style={styles.itemTitle}>{item.topic}</Text>
                  <Text style={styles.itemCategory}>
                    {item.impact.toUpperCase()} impact · {item.category}
                  </Text>
                </View>
                <Text style={styles.itemBody}>{item.description}</Text>
                <Text style={{ fontSize: 8, color: COLORS.muted }}>
                  Why it matters: {item.whyItMatters}
                </Text>
              </View>
            ))
          )}
        </View>

        {/* Contradictions */}
        {analysis.contradictions.length > 0 ? (
          <View style={styles.section}>
            <View style={styles.sectionHeadingRow}>
              <Text style={styles.sectionHeading}>
                Potential Contradictions ({analysis.contradictions.length})
              </Text>
              <Text
                style={{
                  ...styles.sectionBadge,
                  backgroundColor: COLORS.missingBg,
                  color: COLORS.missing,
                }}
              >
                Flagged
              </Text>
            </View>
            {analysis.contradictions.map((item) => (
              <View key={item.id} style={styles.itemCard} wrap={false}>
                <Text style={styles.itemTitle}>{item.topic}</Text>
                <Text style={styles.itemBody}>{item.explanation}</Text>
                <View style={{ ...styles.quoteBox, borderLeftColor: COLORS.missing }}>
                  <Text style={styles.quoteLabel}>Statement A</Text>
                  <Text style={styles.quoteText}>&ldquo;{item.statementA.quote}&rdquo;</Text>
                </View>
                <View style={{ ...styles.quoteBox, borderLeftColor: COLORS.missing }}>
                  <Text style={styles.quoteLabel}>Statement B</Text>
                  <Text style={styles.quoteText}>&ldquo;{item.statementB.quote}&rdquo;</Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {/* Deliverables */}
        <View style={styles.section}>
          <View style={styles.sectionHeadingRow}>
            <Text style={styles.sectionHeading}>
              4. Deliverables Checklist ({analysis.deliverables.length})
            </Text>
          </View>
          {analysis.deliverables.length === 0 ? (
            <Text style={styles.emptyText}>No deliverables listed.</Text>
          ) : (
            analysis.deliverables.map((item) => (
              <View key={item.id} style={styles.deliverableRow} wrap={false}>
                <Text style={styles.checkboxText}>
                  {item.completed ? "[x]" : "[ ]"}
                </Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemTitle}>
                    {item.title}
                    {item.status === "conditional" ? " (conditional)" : ""}
                  </Text>
                  <Text style={{ fontSize: 8.5, color: COLORS.secondary }}>
                    {item.description}
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>

        {/* Client Questions */}
        <View style={styles.section}>
          <View style={styles.sectionHeadingRow}>
            <Text style={styles.sectionHeading}>
              5. Prioritised Client Questions ({analysis.clientQuestions.length})
            </Text>
          </View>
          {analysis.clientQuestions.length === 0 ? (
            <Text style={styles.emptyText}>No client questions generated.</Text>
          ) : (
            analysis.clientQuestions.map((item, idx) => (
              <View key={item.id} style={styles.itemCard} wrap={false}>
                <View style={styles.itemHeaderRow}>
                  <Text style={styles.itemTitle}>
                    {idx + 1}. {item.question}
                  </Text>
                  <Text style={styles.itemCategory}>
                    {item.priority.toUpperCase()}
                    {item.blocking ? " · Blocking" : ""}
                  </Text>
                </View>
                <Text style={{ fontSize: 8.5, color: COLORS.secondary }}>
                  {item.rationale}
                </Text>
              </View>
            ))
          )}
        </View>

        {/* Client Clarification Responses */}
        {responseEvents.length > 0 ? (
          <View style={styles.section}>
            <View style={styles.sectionHeadingRow}>
              <Text style={styles.sectionHeading}>
                6. Client-Provided Clarifications ({responseEvents.length})
              </Text>
              <Text
                style={{
                  ...styles.sectionBadge,
                  backgroundColor: COLORS.surface,
                  color: COLORS.accent,
                }}
              >
                Pending Reconciliation
              </Text>
            </View>
            <Text style={{ fontSize: 7.5, color: COLORS.muted, marginBottom: 6 }}>
              Client responses are recorded separately and do not automatically modify
              verified original scope until reviewed by the freelancer.
            </Text>
            {responseEvents.map((ev, idx) => {
              const p = ev.payload as unknown as ClientResponsePayload;
              return (
                <View key={ev.id} style={styles.itemCard} wrap={false}>
                  <Text style={styles.itemTitle}>
                    Response #{idx + 1}
                    {p.respondentName ? ` · ${p.respondentName}` : ""} ·{" "}
                    {new Date(ev.createdAt).toLocaleString("en-US", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </Text>
                  {(p.questionAnswers ?? []).map((qa) => (
                    <Text key={qa.questionId} style={{ fontSize: 8.5, marginTop: 2 }}>
                      Q: {questionMap.get(qa.questionId) ?? qa.questionId} → A:{" "}
                      {qa.answer}
                    </Text>
                  ))}
                  {(p.requirementFeedback ?? []).map((rf) => (
                    <Text key={rf.requirementId} style={{ fontSize: 8.5, marginTop: 2 }}>
                      Feedback [{rf.requirementId}]: {rf.feedback}
                      {rf.note ? ` — ${rf.note}` : ""}
                    </Text>
                  ))}
                  {p.additionalNote ? (
                    <Text style={{ fontSize: 8, color: COLORS.muted, marginTop: 3 }}>
                      Note: {p.additionalNote}
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : null}

        {/* Approved Scope Summary */}
        {scopeApprovals && Object.keys(scopeApprovals).length > 0 ? (
          <View style={styles.section}>
            <View style={styles.sectionHeadingRow}>
              <Text style={styles.sectionHeading}>
                Freelancer Scope Decisions
              </Text>
              <Text
                style={{
                  ...styles.sectionBadge,
                  backgroundColor: COLORS.surface,
                  color: COLORS.accent,
                }}
              >
                Human Reviewed
              </Text>
            </View>
            {Object.values(scopeApprovals).map((entry) => {
              const label =
                entry.decision === "included"
                  ? "Approved for project scope"
                  : entry.decision === "excluded"
                    ? "Excluded"
                    : entry.decision === "conditional"
                      ? "Needs clarification"
                      : "Awaiting decision";
              return (
                <Text
                  key={entry.requirementId}
                  style={{ fontSize: 8.5, marginBottom: 2, color: COLORS.secondary }}
                >
                  - {entry.requirementId}: {label} (updated{" "}
                  {new Date(entry.updatedAt).toLocaleString("en-US", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                  )
                </Text>
              );
            })}
          </View>
        ) : null}

        {/* Project Execution Plan */}
        {executionPlan ? (
          <View style={styles.section}>
            <View style={styles.sectionHeadingRow}>
              <Text style={styles.sectionHeading}>
                Project Execution Plan ({executionPlan.projectType})
              </Text>
              <Text
                style={{
                  ...styles.sectionBadge,
                  backgroundColor: COLORS.surface,
                  color: COLORS.accent,
                }}
              >
                {executionPlan.steps.length} Steps
              </Text>
            </View>
            {executionPlan.isStale ? (
              <Text style={styles.noteText}>
                WARNING: {executionPlan.staleReason ?? "Plan may be outdated."}
              </Text>
            ) : null}
            <Text style={{ fontSize: 8.5, color: COLORS.secondary, marginBottom: 6 }}>
              {executionPlan.overview}
            </Text>

            <Text style={{ fontSize: 9, fontFamily: "Helvetica-Bold", marginBottom: 3 }}>
              Technology Stack &amp; Provenance
            </Text>
            {executionPlan.techStack.map((tech) => {
              const statusLabel =
                tech.approvalStatus === "client_specified"
                  ? "Client specified"
                  : tech.approvalStatus === "approved"
                    ? "AI proposed — approved"
                    : tech.approvalStatus === "rejected"
                      ? "AI proposed — rejected"
                      : "AI proposed — approval required";
              return (
                <View key={tech.id} style={{ marginBottom: 3 }}>
                  <Text style={{ fontSize: 8.2, color: COLORS.ink }}>
                    - {tech.layer}: {tech.recommended} [{statusLabel}]
                  </Text>
                  <Text style={{ fontSize: 7.5, color: COLORS.muted, paddingLeft: 8 }}>
                    {tech.rationale}
                    {tech.quote && tech.approvalStatus === "client_specified"
                      ? ` (Source quote: "${tech.quote}")`
                      : " (No direct client quotation)"}
                  </Text>
                </View>
              );
            })}

            <Text
              style={{
                fontSize: 9,
                fontFamily: "Helvetica-Bold",
                marginTop: 6,
                marginBottom: 3,
              }}
            >
              UI/UX &amp; Theme Direction [
              {executionPlan.designDirection.approvalStatus === "client_specified"
                ? "Client specified"
                : executionPlan.designDirection.approvalStatus === "approved"
                  ? "Approved"
                  : executionPlan.designDirection.approvalStatus === "rejected"
                    ? "Needs revision"
                    : "AI proposed — approval required"}
              ]
            </Text>
            <Text style={{ fontSize: 8, color: COLORS.secondary, marginBottom: 6 }}>
              Mood: {executionPlan.designDirection.proposedDirection.mood} · Colours:{" "}
              {executionPlan.designDirection.proposedDirection.colors} · Typography:{" "}
              {executionPlan.designDirection.proposedDirection.typography} · Layout:{" "}
              {executionPlan.designDirection.proposedDirection.layout}
            </Text>

            <Text style={{ fontSize: 9, fontFamily: "Helvetica-Bold", marginBottom: 4 }}>
              E. Numbered Development Guide
            </Text>
            {executionPlan.steps.map((step, idx) => {
              const orderLabel =
                idx === 0
                  ? "Start here"
                  : idx === executionPlan.steps.length - 1
                    ? "Final step"
                    : idx === 1
                      ? "After this"
                      : "Then continue";
              return (
                <View key={step.id} style={styles.itemCard} wrap={false}>
                  <View style={styles.itemHeaderRow}>
                    <Text style={styles.itemTitle}>
                      Step {step.stepNumber}: {step.title} ({step.phase})
                    </Text>
                    <Text style={styles.itemCategory}>
                      {orderLabel} · {step.origin}
                    </Text>
                  </View>
                  <Text style={styles.itemBody}>Build: {step.whatToDo}</Text>
                  <Text style={{ fontSize: 7.8, color: COLORS.secondary, marginBottom: 2 }}>
                    Why: {step.whyNecessary}
                  </Text>
                  <Text style={{ fontSize: 7.8, color: COLORS.muted }}>
                    Tools: {step.toolsAndTech.join(", ") || "TBD"} · Prerequisites:{" "}
                    {step.dependencies.length > 0
                      ? step.dependencies.join(", ")
                      : "None"}
                    {step.linkedRequirementIds.length > 0
                      ? ` · Reqs: ${step.linkedRequirementIds.join(", ")}`
                      : ""}
                  </Text>
                  <Text style={{ fontSize: 7.8, color: COLORS.secondary, marginTop: 2 }}>
                    Output: {step.expectedOutput} · Done when: {step.completionCriteria}
                  </Text>
                  {step.recommendedTests.length > 0 ? (
                    <Text style={{ fontSize: 7.5, color: COLORS.muted, marginTop: 1 }}>
                      Tests: {step.recommendedTests.join("; ")}
                    </Text>
                  ) : null}
                </View>
              );
            })}

            {executionPlan.engineeringPractices.length > 0 ? (
              <View style={{ marginTop: 6 }}>
                <Text style={{ fontSize: 9, fontFamily: "Helvetica-Bold", marginBottom: 2 }}>
                  F. Software Engineering Practices Checklist
                </Text>
                {executionPlan.engineeringPractices.map((ep, idx) => (
                  <Text
                    key={`${ep.practice}-${idx}`}
                    style={{ fontSize: 7.8, color: COLORS.secondary, marginBottom: 1 }}
                  >
                    [ ] {ep.practice} ({ep.appliesToPhase}): {ep.rationale}
                  </Text>
                ))}
              </View>
            ) : null}

            <View style={{ marginTop: 6 }}>
              <Text style={{ fontSize: 9, fontFamily: "Helvetica-Bold", marginBottom: 2 }}>
                G. Testing Plan
              </Text>
              <Text style={{ fontSize: 7.8, color: COLORS.secondary }}>
                Verify all unit, integration, security, and acceptance checks listed in
                each development step above before handing over to the client.
              </Text>
            </View>

            <View style={{ marginTop: 6 }}>
              <Text style={{ fontSize: 9, fontFamily: "Helvetica-Bold", marginBottom: 2 }}>
                H. Final Deployment &amp; Handover
              </Text>
              <Text style={{ fontSize: 7.8, color: COLORS.secondary }}>
                [ ] Production build passes cleanly with zero type/lint errors.{"\n"}
                [ ] Environment variables and API keys configured securely on the host.{"\n"}
                [ ] Core user flows verified live on the deployed URL or target runtime.{"\n"}
                [ ] Documentation and setup instructions handed over to the client.
              </Text>
            </View>
          </View>
        ) : null}

        {/* Preliminary Project Estimate */}
        {estimate && estSummary ? (
          <View style={styles.section}>
            <View style={styles.sectionHeadingRow}>
              <Text style={styles.sectionHeading}>
                Preliminary Project Estimate (PERT)
              </Text>
              <Text
                style={{
                  ...styles.sectionBadge,
                  backgroundColor: COLORS.surface,
                  color: COLORS.accent,
                }}
              >
                AI-Suggested · Draft
              </Text>
            </View>
            <Text style={{ fontSize: 7.5, color: COLORS.muted, marginBottom: 6 }}>
              AI-suggested preliminary estimate — review and edit before sharing. Covers
              verified Confirmed features and deliverables only (Unclear items, Missing
              decisions, unapproved AI proposals, and non-build constraints such as
              deadlines are excluded). Person-hours do not equal calendar duration. Not
              a guaranteed quotation.
            </Text>
            {estimate.isStale ? (
              <Text style={{ ...styles.noteText, marginBottom: 6 }}>
                WARNING: {estimate.staleReason ?? "Estimate requires review."}
              </Text>
            ) : null}
            <View style={{ ...styles.tableRow, fontFamily: "Helvetica-Bold", fontSize: 8 }}>
              <Text style={{ flex: 3 }}>Task</Text>
              <Text style={{ flex: 1, textAlign: "right" }}>O</Text>
              <Text style={{ flex: 1, textAlign: "right" }}>M</Text>
              <Text style={{ flex: 1, textAlign: "right" }}>P</Text>
              <Text style={{ flex: 1, textAlign: "right" }}>E (hrs)</Text>
            </View>
            {estimate.tasks.map((task) => (
              <View key={task.id} style={styles.tableRow} wrap={false}>
                <View style={{ flex: 3 }}>
                  <Text style={{ fontSize: 8.5, fontFamily: "Helvetica-Bold" }}>
                    {task.name}
                  </Text>
                  {task.assumptions.length > 0 ? (
                    <Text style={{ fontSize: 7.5, color: COLORS.muted }}>
                      {task.assumptions.join("; ")}
                    </Text>
                  ) : null}
                </View>
                <Text style={{ flex: 1, textAlign: "right", fontSize: 8.5 }}>
                  {task.optimisticHours}
                </Text>
                <Text style={{ flex: 1, textAlign: "right", fontSize: 8.5 }}>
                  {task.mostLikelyHours}
                </Text>
                <Text style={{ flex: 1, textAlign: "right", fontSize: 8.5 }}>
                  {task.pessimisticHours}
                </Text>
                <Text style={{ flex: 1, textAlign: "right", fontSize: 8.5, fontFamily: "Helvetica-Bold" }}>
                  {estSummary.taskExpectedHours[task.id]}
                </Text>
              </View>
            ))}
            <View style={{ marginTop: 8, padding: 8, backgroundColor: COLORS.surface, borderRadius: 4 }}>
              <Text style={{ fontSize: 8.5, fontFamily: "Helvetica-Bold" }}>
                Total Effort: O={estSummary.totalOptimisticHours}h / E=
                {estSummary.totalExpectedHours}h / P={estSummary.totalPessimisticHours}h
                person-hours
              </Text>
              {estimate.hourlyRate !== null &&
              estSummary.expectedLabourCost !== null &&
              estSummary.contingencyAmount !== null &&
              estSummary.suggestedPlanningBudget !== null ? (
                <>
                  <Text style={{ fontSize: 8.5, marginTop: 2 }}>
                    Rate: {formatMoney(estimate.hourlyRate, estimate.currency)}/hr ·
                    Expected Labour:{" "}
                    {formatMoney(estSummary.expectedLabourCost, estimate.currency)} ·
                    Contingency ({estimate.contingencyPercent}%):{" "}
                    {formatMoney(estSummary.contingencyAmount, estimate.currency)}
                  </Text>
                  <Text style={{ fontSize: 9, fontFamily: "Helvetica-Bold", marginTop: 2 }}>
                    Suggested Planning Budget:{" "}
                    {formatMoney(estSummary.suggestedPlanningBudget, estimate.currency)}
                  </Text>
                </>
              ) : (
                <Text style={{ fontSize: 8, color: COLORS.muted, marginTop: 2 }}>
                  Hourly rate not yet entered — monetary pricing has not been calculated.
                </Text>
              )}
              {estimate.externalExpenses.length > 0 ? (
                <>
                  <Text style={{ fontSize: 8, color: COLORS.secondary, marginTop: 3 }}>
                    External Expenses (separate):{" "}
                    {estimate.externalExpenses
                      .map((e) => `${e.name} (${formatMoney(e.amount, estimate.currency)})`)
                      .join(", ")}{" "}
                    · Total: {formatMoney(estSummary.externalExpensesTotal, estimate.currency)}
                  </Text>
                  {estSummary.totalEstimatedCostWithExpenses !== null ? (
                    <Text style={{ fontSize: 8.5, fontFamily: "Helvetica-Bold", marginTop: 2 }}>
                      Total Estimated Project Cost (incl. external expenses):{" "}
                      {formatMoney(estSummary.totalEstimatedCostWithExpenses, estimate.currency)}
                    </Text>
                  ) : null}
                </>
              ) : null}
            </View>
          </View>
        ) : null}

        {/* Original Client Request */}
        <View style={styles.section}>
          <View style={styles.sectionHeadingRow}>
            <Text style={styles.sectionHeading}>Original Client Request</Text>
          </View>
          <View style={styles.requestBox}>
            <Text style={styles.requestText}>{analysis.originalRequest}</Text>
          </View>
        </View>

        <View style={styles.footer} fixed>
          <Text>BriefReady · Evidence-verified project brief</Text>
          <Text
            render={({ pageNumber, totalPages }) =>
              `Page ${pageNumber} of ${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );
}
