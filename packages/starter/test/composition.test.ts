// The composition root on workerd: it wraps the D1 binding and injects ports, and it runs no query.
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createApp } from "../apps/api/src/app";
import type { Bindings } from "../apps/api/src/bindings";
import { compose, createPlatform } from "../apps/api/src/composition";
import { createAppRouter } from "../apps/api/src/router";
import { queryUrl } from "./helpers";

/** A D1 binding that records every method call made on it (and on the statements it returns). */
function recordingD1(target: D1Database): { db: D1Database; calls: string[] } {
  const calls: string[] = [];
  const db = new Proxy(target, {
    get(obj, prop, receiver) {
      const value: unknown = Reflect.get(obj, prop, receiver);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        calls.push(String(prop));
        return (value as (...a: unknown[]) => unknown).apply(obj, args);
      };
    },
  });
  return { db, calls };
}

describe("composition root", () => {
  it("creates the Drizzle database from the D1 binding of the environment", () => {
    const platform = createPlatform(env);
    // Db does not expose $client (ADR-019 D-2 (b)); the test reads the runtime property to see the binding.
    expect(Reflect.get(platform.db, "$client")).toBe(env.DB);
  });

  it("injects the platform clock into the use-case", async () => {
    const fixed = new Date("2026-12-10T00:00:00.000Z");
    const deps = compose(env, { db: createPlatform(env).db, now: () => fixed });
    const caller = createAppRouter(deps).createCaller({ userId: null });
    expect(await caller.system.echo({ text: "hi" })).toEqual({ text: "hi", length: 2, at: "2026-12-10T00:00:00.000Z" });
  });

  it("runs no database call while composing and serving a request", async () => {
    const { db, calls } = recordingD1(env.DB);
    const bindings: Bindings = { DB: db };
    compose(bindings);
    const res = await createApp().request(queryUrl("system.echo", { text: "x" }), undefined, bindings);
    expect(res.status).toBe(200);
    expect(calls).toEqual([]);
  });

  it("composes a fresh router per environment (bindings are not captured at import time)", async () => {
    const seen: Bindings[] = [];
    const app = createApp((e) => {
      seen.push(e);
      return createAppRouter(compose(e));
    });
    await app.request(queryUrl("system.echo", { text: "x" }), undefined, env);
    expect(seen).toEqual([env]);
  });
});
