import type { UpdateProjectPayload } from "@/features/projects/types/project";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

export interface SaveStateSnapshot {
  status: SaveStatus;
  error: string | null;
  lastSavedAt: string | null;
  failedProjectId: string | null;
}

export interface AutosaveManagerOptions {
  saveFn: (
    projectId: string,
    patch: UpdateProjectPayload
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
  onStatusChange?: (snapshot: SaveStateSnapshot) => void;
  delayMs?: number;
}

/**
 * Project-keyed debounced autosave queue that strictly isolates pending edits
 * per projectId and supports awaited flushes before switching/resetting.
 */
export class ProjectAutosaveManager {
  private readonly saveFn: AutosaveManagerOptions["saveFn"];
  private readonly onStatusChange?: AutosaveManagerOptions["onStatusChange"];
  private readonly delayMs: number;
  private readonly pending = new Map<string, UpdateProjectPayload>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly inFlight = new Map<string, Promise<boolean>>();
  private readonly failedPatches = new Map<string, UpdateProjectPayload>();
  private status: SaveStateSnapshot = {
    status: "idle",
    error: null,
    lastSavedAt: null,
    failedProjectId: null,
  };

  constructor(options: AutosaveManagerOptions) {
    this.saveFn = options.saveFn;
    this.onStatusChange = options.onStatusChange;
    this.delayMs = options.delayMs ?? 650;
  }

  getSnapshot(): SaveStateSnapshot {
    return this.status;
  }

  private emit(patch: Partial<SaveStateSnapshot>) {
    this.status = { ...this.status, ...patch };
    this.onStatusChange?.(this.status);
  }

  schedule(projectId: string, patch: UpdateProjectPayload): void {
    const existing = this.pending.get(projectId) ?? {};
    this.pending.set(projectId, { ...existing, ...patch });

    const prevTimer = this.timers.get(projectId);
    if (prevTimer) clearTimeout(prevTimer);

    this.emit({ status: "saving", error: null, failedProjectId: null });

    const timer = setTimeout(() => {
      this.timers.delete(projectId);
      void this.flushProject(projectId);
    }, this.delayMs);
    this.timers.set(projectId, timer);
  }

  async flushProject(projectId: string): Promise<boolean> {
    const timer = this.timers.get(projectId);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(projectId);
    }

    // Wait for any already running save for this exact project first.
    const running = this.inFlight.get(projectId);
    if (running) {
      await running;
    }

    const pendingPatch = this.pending.get(projectId);
    const failedPatch = this.failedPatches.get(projectId);
    if (!pendingPatch) {
      return !failedPatch;
    }

    // Merge any unresolved failed patch under the newer pending patch so earlier
    // failed fields are preserved while newer edits win on overlapping fields.
    // Keep failedPatches intact until the combined save actually succeeds.
    const combinedPatch: UpdateProjectPayload = {
      ...(failedPatch ?? {}),
      ...pendingPatch,
    };
    this.pending.delete(projectId);
    this.emit({ status: "saving", error: null, failedProjectId: null });

    const promise = (async () => {
      try {
        const res = await this.saveFn(projectId, combinedPatch);
        if (!res.ok) {
          // Keep combined failed patch merged with any newer edits arrived mid-flight.
          const newer = this.pending.get(projectId);
          this.failedPatches.set(projectId, {
            ...combinedPatch,
            ...(newer ?? {}),
          });
          this.emit({
            status: "error",
            error: res.message,
            failedProjectId: projectId,
          });
          return false;
        }
        // Only remove failed patch after the combined patch succeeds.
        this.failedPatches.delete(projectId);
        // Only mark "saved" if no newer patch for this project is still queued.
        if (!this.pending.has(projectId) && this.failedPatches.size === 0) {
          this.emit({
            status: "saved",
            error: null,
            lastSavedAt: new Date().toISOString(),
            failedProjectId: null,
          });
        }
        return true;
      } catch {
        const newer = this.pending.get(projectId);
        this.failedPatches.set(projectId, {
          ...combinedPatch,
          ...(newer ?? {}),
        });
        this.emit({
          status: "error",
          error: "Could not save changes to your project. Check your connection and retry.",
          failedProjectId: projectId,
        });
        return false;
      } finally {
        this.inFlight.delete(projectId);
      }
    })();

    this.inFlight.set(projectId, promise);
    const ok = await promise;

    // Flush any edits that arrived while this save was in flight.
    if (ok && this.pending.has(projectId)) {
      return this.flushProject(projectId);
    }
    return ok;
  }

  async flushAll(): Promise<boolean> {
    const ids = new Set<string>([
      ...this.timers.keys(),
      ...this.pending.keys(),
      ...this.inFlight.keys(),
      ...this.failedPatches.keys(),
    ]);
    let allOk = true;
    for (const id of ids) {
      const ok = await this.flushProject(id);
      if (!ok) allOk = false;
    }
    if (this.failedPatches.size > 0) {
      allOk = false;
    }
    return allOk;
  }

  async retryFailed(projectId?: string): Promise<boolean> {
    const targetId = projectId ?? this.status.failedProjectId;
    if (!targetId) return true;
    const failed = this.failedPatches.get(targetId);
    if (!failed) return this.flushProject(targetId);
    const newer = this.pending.get(targetId);
    this.pending.set(targetId, { ...failed, ...(newer ?? {}) });
    return this.flushProject(targetId);
  }

  /**
   * Cancels queued saves strictly for a deleted project without affecting others.
   */
  discardProject(projectId: string): void {
    const timer = this.timers.get(projectId);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(projectId);
    }
    this.pending.delete(projectId);
    this.failedPatches.delete(projectId);
    if (this.status.failedProjectId === projectId) {
      this.emit({ status: "idle", error: null, failedProjectId: null });
    }
  }

  dispose(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
  }
}

/**
 * Simple monotonic generation guard preventing stale asynchronous project
 * creation responses from overwriting a newer active session.
 */
export class SessionGenerationGuard {
  private current = 0;

  next(): number {
    this.current += 1;
    return this.current;
  }

  isCurrent(generation: number): boolean {
    return generation === this.current;
  }
}
