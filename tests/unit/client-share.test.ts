import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  generateSecureToken,
  hashToken,
  safeCompareHashes,
} from "@/server/security/tokens";
import {
  ShareServiceError,
  createShareSession,
  getOwnerShareStatus,
  getPublicShareView,
  markResponseReviewed,
  revokeShareSession,
  submitClientResponse,
} from "@/server/shares/share-service";
import type { BriefAnalysisResult } from "@/types";

interface InMemoryShareRow {
  id: string;
  public_token_hash: string;
  owner_token_hash: string;
  project_title: string;
  brief_snapshot: unknown;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
}

interface InMemoryEventRow {
  id: string;
  share_id: string;
  event_type: string;
  payload: Record<string, unknown>;
  created_at: string;
}

/**
 * Minimal in-memory Supabase stub strictly for unit-testing share-service logic
 * and security invariants (never used at runtime).
 */
function createInMemorySupabase() {
  const shares: InMemoryShareRow[] = [];
  const events: InMemoryEventRow[] = [];
  let seq = 1;

  const client = {
    from(table: string) {
      if (table === "brief_shares") {
        return {
          insert(record: Record<string, unknown>) {
            const row: InMemoryShareRow = {
              id: `00000000-0000-4000-8000-${String(seq++).padStart(12, "0")}`,
              public_token_hash: String(record.public_token_hash),
              owner_token_hash: String(record.owner_token_hash),
              project_title: String(record.project_title),
              brief_snapshot: record.brief_snapshot,
              created_at: String(record.created_at),
              expires_at: String(record.expires_at),
              revoked_at: null,
            };
            shares.push(row);
            return {
              select: () => ({
                single: async () => ({ data: row, error: null }),
              }),
            };
          },
          select() {
            let matchFn: (r: InMemoryShareRow) => boolean = () => true;
            const builder = {
              eq(col: string, val: string) {
                matchFn = (r) => (r as unknown as Record<string, unknown>)[col] === val;
                return builder;
              },
              maybeSingle: async () => ({
                data: shares.find(matchFn) ?? null,
                error: null,
              }),
            };
            return builder;
          },
          update(patch: Partial<InMemoryShareRow>) {
            return {
              eq: async (col: string, val: string) => {
                const target = shares.find(
                  (r) => (r as unknown as Record<string, unknown>)[col] === val
                );
                if (target) Object.assign(target, patch);
                return { error: null };
              },
            };
          },
        };
      }

      if (table === "brief_share_events") {
        return {
          insert(record: Record<string, unknown>) {
            const row: InMemoryEventRow = {
              id: `10000000-0000-4000-8000-${String(seq++).padStart(12, "0")}`,
              share_id: String(record.share_id),
              event_type: String(record.event_type),
              payload: (record.payload as Record<string, unknown>) ?? {},
              created_at: new Date().toISOString(),
            };
            events.push(row);
            return {
              select: () => ({
                single: async () => ({ data: row, error: null }),
              }),
              then: (resolve: (val: unknown) => void) =>
                resolve({ data: row, error: null }),
            };
          },
          select() {
            const filters: Array<[string, string]> = [];
            const builder = {
              eq(col: string, val: string) {
                filters.push([col, val]);
                return builder;
              },
              order: async () => ({
                data: events.filter((e) =>
                  filters.every(
                    ([k, v]) => (e as unknown as Record<string, unknown>)[k] === v
                  )
                ),
                error: null,
              }),
              maybeSingle: async () => ({
                data:
                  events.find((e) =>
                    filters.every(
                      ([k, v]) => (e as unknown as Record<string, unknown>)[k] === v
                    )
                  ) ?? null,
                error: null,
              }),
            };
            return builder;
          },
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  };

  return { client: client as unknown as SupabaseClient, shares, events };
}

function sampleAnalysis(): BriefAnalysisResult {
  return {
    id: "brief_1",
    analyzedAt: "2026-12-31T00:00:00.000Z",
    modelUsed: "gemini-3.5-flash-lite",
    projectTitle: "BrightSmile Clinic",
    summary: "Clinic booking site.",
    originalRequest: "Build a dental clinic site with online booking.",
    confirmedRequirements: [
      {
        id: "req_1",
        title: "Online booking",
        statement: "Patients book appointments online.",
        originalStatement: "Patients book appointments online.",
        classification: "confirmed",
        originalClassification: "confirmed",
        category: "Functionality",
        evidence: {
          quote: "online booking",
          sourceSpan: {
            quote: "online booking",
            start: 33,
            end: 47,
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
      },
    ],
    unclearRequirements: [],
    missingDecisions: [
      {
        id: "miss_1",
        topic: "Hosting",
        description: "Hosting provider not specified.",
        whyItMatters: "Deployment planning.",
        impact: "medium",
        category: "Technical",
      },
    ],
    contradictions: [],
    deliverables: [],
    clientQuestions: [
      {
        id: "q_1",
        question: "Which hosting provider do you prefer?",
        rationale: "Needed for deployment.",
        relatedType: "missing_decision",
        relatedIds: ["miss_1"],
        priority: "medium",
        priorityScore: 55,
        blocking: false,
        impact: "medium",
        uncertainty: "high",
      },
      {
        id: "q_2",
        question: "Do you want email reminders enabled?",
        rationale: "Clarifies notification scope.",
        relatedType: "missing_decision",
        relatedIds: ["miss_1"],
        priority: "low",
        priorityScore: 35,
        blocking: false,
        impact: "low",
        uncertainty: "medium",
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

describe("token security", () => {
  it("generates unique high-entropy tokens and verifies hashes in constant time", () => {
    const t1 = generateSecureToken();
    const t2 = generateSecureToken();
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThanOrEqual(40);
    expect(safeCompareHashes(hashToken(t1), hashToken(t1))).toBe(true);
    expect(safeCompareHashes(hashToken(t1), hashToken(t2))).toBe(false);
  });
});

describe("share-service workflows & security invariants", () => {
  it("hashes both tokens before storage and keeps owner token out of public URL", async () => {
    const db = createInMemorySupabase();
    const created = await createShareSession({
      analysis: sampleAnalysis(),
      baseOrigin: "https://briefready.example",
      client: db.client,
    });

    expect(created.publicUrl).toContain(`/review/${created.publicToken}`);
    expect(created.publicUrl).not.toContain(created.ownerToken);
    expect(db.shares[0]?.public_token_hash).toBe(hashToken(created.publicToken));
    expect(db.shares[0]?.owner_token_hash).toBe(hashToken(created.ownerToken));
    expect(db.shares[0]?.public_token_hash).not.toBe(created.publicToken);
  });

  it("supports partial answers, immutable append-only history, owner auth, and mark reviewed", async () => {
    const db = createInMemorySupabase();
    const created = await createShareSession({
      analysis: sampleAnalysis(),
      baseOrigin: "https://briefready.example",
      client: db.client,
    });

    // Public view never exposes owner credentials
    const publicView = await getPublicShareView(created.publicToken, db.client);
    expect(publicView.status).toBe("active");
    expect(publicView).not.toHaveProperty("owner_token_hash");
    expect(publicView).not.toHaveProperty("ownerToken");

    // Partial submission #1 (answers only q_1)
    const sub1 = await submitClientResponse({
      publicToken: created.publicToken,
      response: {
        questionAnswers: [{ questionId: "q_1", answer: "Vercel" }],
        requirementFeedback: [{ requirementId: "req_1", feedback: "correct" }],
      },
      client: db.client,
    });

    // Follow-up correction submission #2 (appends new immutable event)
    await submitClientResponse({
      publicToken: created.publicToken,
      response: {
        questionAnswers: [{ questionId: "q_1", answer: "Actually Netlify" }],
        requirementFeedback: [],
        additionalNote: "We already have a Netlify account.",
      },
      client: db.client,
    });

    // Reject forged/unknown question ID
    await expect(
      submitClientResponse({
        publicToken: created.publicToken,
        response: {
          questionAnswers: [{ questionId: "q_forged_999", answer: "Oops" }],
          requirementFeedback: [],
        },
        client: db.client,
      })
    ).rejects.toMatchObject({ code: "INVALID_INPUT", status: 400 });

    // Wrong owner token rejected with 401
    await expect(
      getOwnerShareStatus({
        shareId: created.shareId,
        ownerToken: "wrong_owner_token",
        client: db.client,
      })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED", status: 401 });

    // Valid owner token sees BOTH historical responses (append-only)
    const status = await getOwnerShareStatus({
      shareId: created.shareId,
      ownerToken: created.ownerToken,
      client: db.client,
    });
    const responseEvents = status.events.filter(
      (e) => e.eventType === "client_response"
    );
    expect(responseEvents).toHaveLength(2);
    expect(status.answeredQuestionIds).toEqual(["q_1"]);
    expect(status.totalQuestions).toBe(2);

    // Mark submission #1 as reviewed
    await markResponseReviewed({
      shareId: created.shareId,
      ownerToken: created.ownerToken,
      eventId: sub1.eventId,
      client: db.client,
    });
    const afterReview = await getOwnerShareStatus({
      shareId: created.shareId,
      ownerToken: created.ownerToken,
      client: db.client,
    });
    expect(afterReview.reviewedResponseEventIds).toContain(sub1.eventId);
  });

  it("blocks cross-share access and rejects expired or revoked links", async () => {
    const db = createInMemorySupabase();
    const shareA = await createShareSession({
      analysis: sampleAnalysis(),
      baseOrigin: "https://briefready.example",
      client: db.client,
    });
    const shareB = await createShareSession({
      analysis: sampleAnalysis(),
      baseOrigin: "https://briefready.example",
      client: db.client,
    });

    // Share A's owner token cannot inspect Share B
    await expect(
      getOwnerShareStatus({
        shareId: shareB.shareId,
        ownerToken: shareA.ownerToken,
        client: db.client,
      })
    ).rejects.toBeInstanceOf(ShareServiceError);

    // Revoke Share A -> submission fails with 410 LINK_REVOKED
    await revokeShareSession({
      shareId: shareA.shareId,
      ownerToken: shareA.ownerToken,
      client: db.client,
    });
    await expect(
      submitClientResponse({
        publicToken: shareA.publicToken,
        response: {
          questionAnswers: [{ questionId: "q_1", answer: "Late answer" }],
          requirementFeedback: [],
        },
        client: db.client,
      })
    ).rejects.toMatchObject({ code: "LINK_REVOKED", status: 410 });

    // Expire Share B -> submission fails with 410 LINK_EXPIRED
    db.shares[1]!.expires_at = new Date(Date.now() - 60_000).toISOString();
    await expect(
      submitClientResponse({
        publicToken: shareB.publicToken,
        response: {
          questionAnswers: [{ questionId: "q_1", answer: "Expired answer" }],
          requirementFeedback: [],
        },
        client: db.client,
      })
    ).rejects.toMatchObject({ code: "LINK_EXPIRED", status: 410 });
  });
});
