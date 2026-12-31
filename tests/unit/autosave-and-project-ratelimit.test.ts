import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  ProjectAutosaveManager,
  SessionGenerationGuard,
} from "@/features/projects/utils/autosave-manager";
import type { UpdateProjectPayload } from "@/features/projects/types/project";

vi.mock("@/server/security/rate-limit", async () => {
  const actual = await vi.importActual<typeof import("@/server/security/rate-limit")>(
    "@/server/security/rate-limit"
  );
  return {
    ...actual,
    checkScopedRateLimit: vi.fn(),
  };
});

import { checkScopedRateLimit } from "@/server/security/rate-limit";
import { POST as createProjectRoute } from "@/app/api/projects/route";
import {
  PATCH as updateProjectRoute,
  DELETE as deleteProjectRoute,
} from "@/app/api/projects/[id]/route";

describe("ProjectAutosaveManager isolation & durability", () => {
  it("never mixes pending updates between Project A and Project B", async () => {
    const calls: Array<{ id: string; patch: UpdateProjectPayload }> = [];
    const manager = new ProjectAutosaveManager({
      delayMs: 5000,
      saveFn: async (projectId, patch) => {
        calls.push({ id: projectId, patch });
        return { ok: true };
      },
    });

    manager.schedule("proj_A", { summary: "Project A edit 1" });
    manager.schedule("proj_B", { summary: "Project B edit 1" });
    manager.schedule("proj_A", { activeStep: "scope" });

    const ok = await manager.flushAll();
    expect(ok).toBe(true);
    expect(calls).toHaveLength(2);

    const callA = calls.find((c) => c.id === "proj_A");
    const callB = calls.find((c) => c.id === "proj_B");
    expect(callA?.patch).toEqual({
      summary: "Project A edit 1",
      activeStep: "scope",
    });
    expect(callB?.patch).toEqual({
      summary: "Project B edit 1",
    });
    manager.dispose();
  });

  it("flushes pending edits before switching projects or starting New Analysis", async () => {
    const events: string[] = [];
    let releaseSave!: () => void;
    const manager = new ProjectAutosaveManager({
      delayMs: 5000,
      saveFn: async (projectId) => {
        events.push(`save_start:${projectId}`);
        await new Promise<void>((resolve) => {
          releaseSave = resolve;
        });
        events.push(`save_done:${projectId}`);
        return { ok: true };
      },
    });

    manager.schedule("proj_A", { summary: "Unsaved edit before switch" });
    const flushPromise = manager.flushAll().then(() => {
      events.push("switch_to_new_or_B");
    });

    // Wait a microtask so saveFn starts
    await Promise.resolve();
    expect(events).toEqual(["save_start:proj_A"]);
    releaseSave();
    await flushPromise;

    expect(events).toEqual([
      "save_start:proj_A",
      "save_done:proj_A",
      "switch_to_new_or_B",
    ]);
    manager.dispose();
  });

  it("surfaces save failures clearly and retries without losing the failed patch", async () => {
    let attempt = 0;
    const statuses: string[] = [];
    const manager = new ProjectAutosaveManager({
      delayMs: 5000,
      saveFn: async (_id, patch) => {
        attempt++;
        if (attempt === 1) {
          return { ok: false, message: "Database temporarily unavailable." };
        }
        expect(patch.summary).toBe("Important edit");
        return { ok: true };
      },
      onStatusChange: (snap) => statuses.push(snap.status),
    });

    manager.schedule("proj_A", { summary: "Important edit" });
    const firstOk = await manager.flushProject("proj_A");
    expect(firstOk).toBe(false);
    expect(manager.getSnapshot().status).toBe("error");
    expect(manager.getSnapshot().error).toBe("Database temporarily unavailable.");
    expect(manager.getSnapshot().failedProjectId).toBe("proj_A");

    const retryOk = await manager.retryFailed("proj_A");
    expect(retryOk).toBe(true);
    expect(manager.getSnapshot().status).toBe("saved");
    expect(statuses).toContain("error");
    expect(statuses[statuses.length - 1]).toBe("saved");
    manager.dispose();
  });

  it("flushAll returns false when an unresolved failedPatch exists and blocks switch/reset until retried", async () => {
    let failA = true;
    const savedIds: string[] = [];
    const manager = new ProjectAutosaveManager({
      delayMs: 5000,
      saveFn: async (projectId, patch) => {
        savedIds.push(projectId);
        if (projectId === "proj_A" && failA) {
          return { ok: false, message: "Network offline." };
        }
        expect(patch.summary).toBe("Unsaved A edit");
        return { ok: true };
      },
    });

    manager.schedule("proj_A", { summary: "Unsaved A edit" });
    // First flush fails -> pending is cleared, failedPatches retains proj_A
    expect(await manager.flushProject("proj_A")).toBe(false);
    expect(manager.getSnapshot().failedProjectId).toBe("proj_A");

    // Calling flushAll() for project switch or New Analysis MUST return false
    // and preserve error state instead of allowing navigation to drop edits.
    expect(await manager.flushAll()).toBe(false);
    expect(manager.getSnapshot().status).toBe("error");
    expect(manager.getSnapshot().failedProjectId).toBe("proj_A");

    // Retrying without passing an explicit project ID targets failedProjectId ("proj_A")
    failA = false;
    expect(await manager.retryFailed(manager.getSnapshot().failedProjectId ?? undefined)).toBe(true);
    expect(savedIds).toEqual(["proj_A", "proj_A"]);
    expect(manager.getSnapshot().status).toBe("saved");
    expect(await manager.flushAll()).toBe(true);
    manager.dispose();
  });

  it("retries using the stored failedProjectId even when another project is active", async () => {
    let failA = true;
    const retried: string[] = [];
    const manager = new ProjectAutosaveManager({
      delayMs: 5000,
      saveFn: async (projectId) => {
        retried.push(projectId);
        if (projectId === "proj_A" && failA) {
          return { ok: false, message: "Transient 500." };
        }
        return { ok: true };
      },
    });

    manager.schedule("proj_A", { summary: "Edit on A" });
    await manager.flushProject("proj_A");
    expect(manager.getSnapshot().failedProjectId).toBe("proj_A");

    // Explicitly passing failedProjectId (not a different activeProjectId) recovers proj_A
    failA = false;
    const ok = await manager.retryFailed(manager.getSnapshot().failedProjectId ?? undefined);
    expect(ok).toBe(true);
    expect(retried).toEqual(["proj_A", "proj_A"]);
    expect(manager.getSnapshot().failedProjectId).toBeNull();
    manager.dispose();
  });

  it("merges failed patch with newer pending edits, lets newer fields win, and keeps failed state on repeated failure", async () => {
    const sentPatches: UpdateProjectPayload[] = [];
    let shouldFail = true;
    const manager = new ProjectAutosaveManager({
      delayMs: 5000,
      saveFn: async (_projectId, patch) => {
        sentPatches.push(patch);
        if (shouldFail) {
          return { ok: false, message: "Still offline." };
        }
        return { ok: true };
      },
    });

    // 1. First save fails with { summary: "Original edit" }
    manager.schedule("proj_A", { summary: "Original edit" });
    expect(await manager.flushProject("proj_A")).toBe(false);
    expect(manager.getSnapshot().status).toBe("error");

    // 2. Newer edit adds { activeStep: "estimate" } and another call fails again
    manager.schedule("proj_A", { activeStep: "estimate" });
    expect(await manager.flushAll()).toBe(false);
    expect(sentPatches[1]).toEqual({
      summary: "Original edit",
      activeStep: "estimate",
    });
    // Error state and combined failed changes remain intact after repeated failure
    expect(manager.getSnapshot().status).toBe("error");
    expect(manager.getSnapshot().error).toBe("Still offline.");
    expect(manager.getSnapshot().failedProjectId).toBe("proj_A");

    // 3. Newer edit overrides the same field (summary) while preserving activeStep
    manager.schedule("proj_A", { summary: "Updated edit" });
    shouldFail = false;
    expect(await manager.flushAll()).toBe(true);
    expect(sentPatches[2]).toEqual({
      summary: "Updated edit",
      activeStep: "estimate",
    });
    expect(manager.getSnapshot().status).toBe("saved");
    expect(manager.getSnapshot().failedProjectId).toBeNull();
    manager.dispose();
  });

  it("prevents stale async project-creation responses from activating an older project", () => {
    const guard = new SessionGenerationGuard();
    const genA = guard.next();
    expect(guard.isCurrent(genA)).toBe(true);

    // User immediately starts Project B before Project A's POST /api/projects resolves
    const genB = guard.next();
    expect(guard.isCurrent(genA)).toBe(false);
    expect(guard.isCurrent(genB)).toBe(true);

    // User starts New Analysis
    const genNew = guard.next();
    expect(guard.isCurrent(genB)).toBe(false);
    expect(guard.isCurrent(genNew)).toBe(true);
  });
});

describe("Project API Upstash write rate limits", () => {
  beforeEach(() => {
    vi.mocked(checkScopedRateLimit).mockReset();
  });

  it("returns 429 and Retry-After on POST /api/projects when rate limit is exceeded", async () => {
    vi.mocked(checkScopedRateLimit).mockResolvedValue({
      allowed: false,
      status: 429,
      limit: 20,
      remaining: 0,
      resetMs: Date.now() + 30000,
      retryAfterSeconds: 30,
      code: "RATE_LIMITED",
      message: "Too many project creation requests.",
    });

    const req = new Request("http://localhost:3000/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const res = await createProjectRoute(req);
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("30");
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("RATE_LIMITED");
  });

  it("returns 429 and Retry-After on PATCH and DELETE /api/projects/[id] when limited", async () => {
    vi.mocked(checkScopedRateLimit).mockResolvedValue({
      allowed: false,
      status: 429,
      limit: 60,
      remaining: 0,
      resetMs: Date.now() + 15000,
      retryAfterSeconds: 15,
      code: "RATE_LIMITED",
      message: "Too many project requests.",
    });

    const id = "00000000-0000-4000-8000-000000000001";
    const patchRes = await updateProjectRoute(
      new Request(`http://localhost:3000/api/projects/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ summary: "Test" }),
      }),
      { params: Promise.resolve({ id }) }
    );
    expect(patchRes.status).toBe(429);
    expect(patchRes.headers.get("Retry-After")).toBe("15");

    const delRes = await deleteProjectRoute(
      new Request(`http://localhost:3000/api/projects/${id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id }) }
    );
    expect(delRes.status).toBe(429);
    expect(delRes.headers.get("Retry-After")).toBe("15");
  });
});
