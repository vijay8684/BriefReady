import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createProjectRecord,
  getProjectRecord,
  listWorkspaceProjects,
  ProjectServiceError,
  updateProjectRecord,
} from "@/server/projects/project-service";
import {
  createShareSession,
  submitClientResponse,
} from "@/server/shares/share-service";
import type { BriefAnalysisResult } from "@/types";

type Row = Record<string, unknown>;

function createInMemorySupabase() {
  const tables: Record<string, Row[]> = {
    brief_workspaces: [],
    brief_projects: [],
    brief_shares: [],
    brief_share_events: [],
  };
  let seq = 1;
  const nextUuid = () =>
    `00000000-0000-4000-8000-${String(seq++).padStart(12, "0")}`;

  const client = {
    from(tableName: string) {
      const rows = tables[tableName]!;
      const filters: Array<(row: Row) => boolean> = [];
      let orderCol: string | null = null;
      let orderAsc = true;
      let mode: "select" | "insert" | "update" | "delete" = "select";
      let payload: Row | null = null;

      const apply = () => {
        if (mode === "insert" && payload) {
          const newRow: Row = {
            id: nextUuid(),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            ...payload,
          };
          rows.push(newRow);
          return [newRow];
        }
        const matched = rows.filter((r) => filters.every((fn) => fn(r)));
        if (mode === "update" && payload) {
          for (const r of matched) Object.assign(r, payload);
          return matched;
        }
        if (mode === "delete") {
          for (const m of matched) {
            const idx = rows.indexOf(m);
            if (idx >= 0) rows.splice(idx, 1);
          }
          return matched;
        }
        const out = [...matched];
        if (orderCol) {
          out.sort((a, b) => {
            const av = String(a[orderCol!] ?? "");
            const bv = String(b[orderCol!] ?? "");
            return orderAsc ? av.localeCompare(bv) : bv.localeCompare(av);
          });
        }
        return out;
      };

      const builder = {
        select() {
          return builder;
        },
        insert(data: Row) {
          mode = "insert";
          payload = data;
          return builder;
        },
        update(data: Row) {
          mode = "update";
          payload = data;
          return builder;
        },
        delete() {
          mode = "delete";
          return builder;
        },
        eq(col: string, val: unknown) {
          filters.push((r) => r[col] === val);
          return builder;
        },
        in(col: string, vals: unknown[]) {
          const set = new Set(vals);
          filters.push((r) => set.has(r[col]));
          return builder;
        },
        order(col: string, opts?: { ascending?: boolean }) {
          orderCol = col;
          orderAsc = opts?.ascending !== false;
          return builder;
        },
        async single() {
          const res = apply();
          if (res.length === 0) return { data: null, error: { message: "Not found" } };
          return { data: res[0], error: null };
        },
        async maybeSingle() {
          const res = apply();
          return { data: res[0] ?? null, error: null };
        },
        then(resolve: (val: { data: Row[]; error: null }) => unknown) {
          return Promise.resolve({ data: apply(), error: null }).then(resolve);
        },
      };
      return builder;
    },
  } as unknown as SupabaseClient;

  return { client, tables };
}

function makeAnalysis(id: string, title: string, reqText: string): BriefAnalysisResult {
  return {
    id,
    analyzedAt: "2026-12-31T16:00:00.000Z",
    modelUsed: "gemini-3.5-flash-lite",
    projectTitle: title,
    summary: `Summary for ${title}`,
    originalRequest: reqText,
    confirmedRequirements: [],
    unclearRequirements: [
      {
        id: "req_1",
        title: "Core Scope",
        statement: `Build ${title}.`,
        originalStatement: `Build ${title}.`,
        classification: "unclear",
        originalClassification: "unclear",
        category: "Scope",
        kind: "feature",
        evidenceStale: false,
        clarificationNeeded: "Confirm core features.",
        evidence: {
          quote: reqText,
          sourceSpan: {
            quote: reqText,
            start: 0,
            end: reqText.length,
            verified: true,
            matchType: "exact",
          },
          semanticSupport: {
            status: "partial",
            confidence: "high",
            rationale: "Broad request.",
            checkedBy: "gemini_and_heuristic",
          },
        },
      },
    ],
    missingDecisions: [],
    contradictions: [],
    deliverables: [],
    clientQuestions: [
      {
        id: "q_1",
        question: `What is the primary goal for ${title}?`,
        rationale: "Defines MVP scope.",
        relatedType: "unclear_requirement",
        relatedIds: ["req_1"],
        priority: "high",
        priorityScore: 90,
        blocking: true,
        impact: "high",
        uncertainty: "high",
      },
    ],
    metadata: {
      totalAtomicRequirements: 1,
      downgradedCount: 0,
      unverifiedQuoteCount: 0,
      warnings: [],
      semanticCheckMode: "gemini",
    },
  };
}

describe("Project History & cross-project isolation workflow", () => {
  it("preserves Project A while working on Project B and flags Project A on new client response", async () => {
    const { client } = createInMemorySupabase();
    const workspaceA = "ws_owner_alpha";
    const workspaceB = "ws_owner_other";

    // 1. Create Project A (AI Resume Builder)
    const projA = await createProjectRecord({
      workspaceId: workspaceA,
      analysis: makeAnalysis(
        "brief_a",
        "AI Resume Builder",
        "I want an AI resume builder in 24 hours using Python."
      ),
      client,
    });

    // Save a freelancer edit to Project A
    const editedAnalysisA = {
      ...projA.analysis,
      summary: "Freelancer-edited summary for AI Resume Builder",
    };
    await updateProjectRecord({
      workspaceId: workspaceA,
      projectId: projA.id,
      patch: { analysis: editedAnalysisA, activeStep: "clarify" },
      client,
    });

    // 2. Create and attach Project A's client review link
    const shareA = await createShareSession({
      analysis: editedAnalysisA,
      baseOrigin: "http://localhost:3000",
      workspaceId: workspaceA,
      projectId: projA.id,
      client,
    });
    await updateProjectRecord({
      workspaceId: workspaceA,
      projectId: projA.id,
      patch: { shareId: shareA.shareId, sharePublicUrl: shareA.publicUrl },
      client,
    });

    // 3. Create Project B (Portfolio Website)
    const projB = await createProjectRecord({
      workspaceId: workspaceA,
      analysis: makeAnalysis("brief_b", "Portfolio Website", "I want a portfolio website."),
      client,
    });

    // 4. Verify both projects exist independently in Project History
    let history = await listWorkspaceProjects(workspaceA, client);
    expect(history).toHaveLength(2);
    expect(history.map((p) => p.projectTitle)).toContain("AI Resume Builder");
    expect(history.map((p) => p.projectTitle)).toContain("Portfolio Website");
    expect(history.every((p) => !p.hasNewClientResponse)).toBe(true);

    // 5. Client submits a response to Project A's link while freelancer is on Project B
    await submitClientResponse({
      publicToken: shareA.publicToken,
      response: {
        questionAnswers: [{ questionId: "q_1", answer: "Build a clean web app for fresh grads." }],
        requirementFeedback: [],
      },
      client,
    });

    // 6. History flags Project A ONLY as having a new client response
    history = await listWorkspaceProjects(workspaceA, client);
    const itemA = history.find((p) => p.id === projA.id)!;
    const itemB = history.find((p) => p.id === projB.id)!;
    expect(itemA.hasNewClientResponse).toBe(true);
    expect(itemA.unreadResponseCount).toBe(1);
    expect(itemB.hasNewClientResponse).toBe(false);
    expect(itemB.totalResponses).toBe(0);

    // 7. Reopen Project A — response appears, edits preserved, NOT auto-marked reviewed
    const reopenedA = await getProjectRecord({
      workspaceId: workspaceA,
      projectId: projA.id,
      client,
    });
    expect(reopenedA.analysis.summary).toBe(
      "Freelancer-edited summary for AI Resume Builder"
    );
    expect(reopenedA.shareStatus?.events.filter((e) => e.eventType === "client_response")).toHaveLength(1);
    expect(reopenedA.shareStatus?.reviewedResponseEventIds).toHaveLength(0);

    // Confirm Project A stays unread until explicitly marked reviewed
    const historyAfterOpen = await listWorkspaceProjects(workspaceA, client);
    expect(
      historyAfterOpen.find((p) => p.id === projA.id)?.hasNewClientResponse
    ).toBe(true);

    // 8. Second client submission preserves earlier submission in history
    await submitClientResponse({
      publicToken: shareA.publicToken,
      response: {
        questionAnswers: [{ questionId: "q_1", answer: "Also support PDF download." }],
        requirementFeedback: [],
      },
      client,
    });
    const reopenedAgain = await getProjectRecord({
      workspaceId: workspaceA,
      projectId: projA.id,
      client,
    });
    expect(
      reopenedAgain.shareStatus?.events.filter((e) => e.eventType === "client_response")
    ).toHaveLength(2);

    // 9. Project B remains completely untouched
    const reopenedB = await getProjectRecord({
      workspaceId: workspaceA,
      projectId: projB.id,
      client,
    });
    expect(reopenedB.shareId).toBeNull();
    expect(reopenedB.analysis.projectTitle).toBe("Portfolio Website");

    // 10. Workspace isolation: another workspace cannot read Project A
    await expect(
      getProjectRecord({ workspaceId: workspaceB, projectId: projA.id, client })
    ).rejects.toThrow(ProjectServiceError);
  });
});
