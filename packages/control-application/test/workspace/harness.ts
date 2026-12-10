import type { RetryPolicy, WorkspaceId } from '@katastudio/control-domain';
import { createWorkspaceService, type WorkspaceService } from '../../src/index.ts';
import { InMemoryClock, InMemorySandboxRuntime, InMemoryWorkspaceRepository } from '../../src/testing.ts';

export interface Harness {
  service: WorkspaceService;
  repo: InMemoryWorkspaceRepository;
  runtime: InMemorySandboxRuntime;
  clock: InMemoryClock;
  /** Completes the pending runtime operation at index (default: the oldest) and delivers its notice. */
  complete(index?: number, success?: boolean): Promise<void>;
  /** Advances the clock and delivers the due retry wakes. */
  advance(ms: number): Promise<void>;
}

export function harness(policy?: RetryPolicy): Harness {
  const repo = new InMemoryWorkspaceRepository();
  const runtime = new InMemorySandboxRuntime();
  const clock = new InMemoryClock(1_000);
  const service = createWorkspaceService(policy ? { repository: repo, runtime, clock, policy } : { repository: repo, runtime, clock });
  return {
    service,
    repo,
    runtime,
    clock,
    async complete(index = 0, success = true) {
      const n = runtime.complete(index, success);
      await service.notify({ workspaceId: n.id, event: n.event });
    },
    async advance(ms) {
      for (const w of clock.advance(ms)) {
        await service.notify({ workspaceId: w.id, event: { kind: 'event', type: 'retry_due', generation: w.generation } });
      }
    },
  };
}

export const OWNER = 'local';
export const WS = 'demo-app' as WorkspaceId;
export const cmd = (idempotencyKey: string, workspaceId: string = WS, owner = OWNER) => ({ owner, workspaceId, idempotencyKey });
