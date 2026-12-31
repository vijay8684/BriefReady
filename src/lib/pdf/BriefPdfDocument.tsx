import React from "react";
import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { BriefAnalysisResult, RequirementItem } from "@/types";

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
            <Text style={styles.itemCategory}>{item.category}</Text>
          </View>
          <Text style={styles.itemBody}>{item.statement}</Text>
          {item.evidenceStale ? (
            <Text style={styles.noteText}>
              Status: Edited — evidence review required
              {item.originalStatement && item.originalStatement !== item.statement
                ? ` (Original statement: ${item.originalStatement})`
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

export function BriefPdfDocument({ analysis }: { analysis: BriefAnalysisResult }) {
  const generatedLabel = new Date(analysis.analyzedAt).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <Document
      title={`${analysis.projectTitle} — BriefReady`}
      author="BriefReady"
      subject="Project Brief & Evidence Verification"
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <Text style={styles.brand}>BriefReady Project Brief</Text>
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
            <Text style={styles.countLabel}>Missing Decisions</Text>
          </View>
          <View style={styles.countBox}>
            <Text style={styles.countValue}>{analysis.deliverables.length}</Text>
            <Text style={styles.countLabel}>Deliverables</Text>
          </View>
          <View style={styles.countBox}>
            <Text style={{ ...styles.countValue, color: COLORS.accent }}>
              {analysis.clientQuestions.length}
            </Text>
            <Text style={styles.countLabel}>Client Questions</Text>
          </View>
        </View>

        {/* Confirmed */}
        <View style={styles.section}>
          <View style={styles.sectionHeadingRow}>
            <Text style={styles.sectionHeading}>
              1. Confirmed Requirements ({analysis.confirmedRequirements.length})
            </Text>
            <Text
              style={{
                ...styles.sectionBadge,
                backgroundColor: COLORS.confirmedBg,
                color: COLORS.confirmed,
              }}
            >
              Confirmed
            </Text>
          </View>
          <RequirementList
            items={analysis.confirmedRequirements}
            accentColor={COLORS.confirmed}
          />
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

        {/* Original Client Request */}
        <View style={styles.section}>
          <View style={styles.sectionHeadingRow}>
            <Text style={styles.sectionHeading}>6. Original Client Request</Text>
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
