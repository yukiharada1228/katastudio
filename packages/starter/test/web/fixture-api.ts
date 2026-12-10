// The booking fixture's API, served in-process for the web tests: the starter's Hono app (apps/api/src/app.ts,
// with its tRPC endpoint, limits and error contract) around the fixture router with the in-memory repository. The
// global fetch is replaced so that the web code's own tRPC client reaches it. Every procedure call is counted, so
// a test can show that a screen did (or did not) fetch again.
import { vi } from "vitest";
import { createApp } from "../../apps/api/src/app";
import type { Bindings } from "../../apps/api/src/bindings";
import { createAppRouter } from "../fixtures/booking/apps/api/src/router";
import { createInMemoryBookingRepository } from "../fixtures/booking/packages/modules/booking/adapters/in-memory-booking-repository";
import type { BookingRepository } from "../fixtures/booking/packages/modules/booking/application/ports";

/** Answers instead of the API for the given procedures of one HTTP request (undefined: let the API answer). */
export type Intercept = (procedures: readonly string[]) => Response | undefined | Promise<Response | undefined>;

export interface FixtureApi {
  /** Procedures in the order they were requested (one entry per procedure of a batch). */
  readonly calls: string[];
  count(procedure: string): number;
  /** The repository the API uses for the current user. */
  repository(): BookingRepository;
  /** Simulates the server-side session: following requests use this user's repository. */
  signIn(userId: string): void;
  intercept(handler: Intercept | undefined): void;
}

const NO_BINDINGS = {} as Bindings;

export function serveFixtureApi(): FixtureApi {
  const repositories = new Map<string, BookingRepository>();
  let user = "anonymous";
  let next = 0;
  let intercept: Intercept | undefined;
  const calls: string[] = [];
  const repository = () => {
    let repo = repositories.get(user);
    if (repo === undefined) {
      repo = createInMemoryBookingRepository();
      repositories.set(user, repo);
    }
    return repo;
  };
  const app = createApp(() => createAppRouter({ booking: { bookings: repository(), newId: () => `bk-${++next}` } }));

  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    const procedures = decodeURIComponent(url.pathname.replace(/^\/api\/trpc\//, "")).split(",");
    calls.push(...procedures);
    const answer = await intercept?.(procedures);
    if (answer !== undefined) return answer;
    // jsdom's AbortSignal is not the one Node's Request accepts; cancellation is not under test here.
    const forwarded: RequestInit = { method: init?.method ?? "GET" };
    if (init?.headers !== undefined) forwarded.headers = init.headers;
    if (init?.body !== undefined) forwarded.body = init.body;
    return app.request(url.href, forwarded, NO_BINDINGS);
  });

  return {
    calls,
    count: (procedure) => calls.filter((c) => c === procedure).length,
    repository,
    signIn(userId) {
      user = userId;
    },
    intercept(handler) {
      intercept = handler;
    },
  };
}

/** A JSON response in the shape of the tRPC error contract, for every procedure of a batch. */
export function trpcErrorResponse(procedures: readonly string[], code: string, httpStatus: number): Response {
  const error = { error: { message: code, code: -32001, data: { code, httpStatus } } };
  return new Response(JSON.stringify(procedures.map(() => error)), {
    status: httpStatus,
    headers: { "content-type": "application/json" },
  });
}

/** A promise with its resolve function, to hold a response until the test releases it. */
export function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
