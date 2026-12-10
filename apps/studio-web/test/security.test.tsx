// Test plan (security): canary secrets and personal data do not appear in the package's files, and a secret typed
// into the form or carried by the session does not leak into the URL, browser storage, the console or the screen.
// Also: no request leaves for a host other than the Studio server.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { makeApiError } from "@katastudio/control-contracts";
import { fireEvent, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { STUDIO, callsOf, installHarness, renderStudio, requests } from "./harness";

installHarness();

// Built at run time so the marker never appears in a tracked file (scripts/ci/check-secrets.ts looks for it).
const CANARY_PREFIX = ["KATA", "CANARY", ""].join("_");
const CANARY = `${CANARY_PREFIX}E1801${Math.random().toString(36).slice(2, 10)}`;

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (["node_modules", "dist", "storybook-static"].includes(n)) return [];
    return statSync(p).isDirectory() ? filesUnder(p) : [p];
  });
}

describe("security", () => {
  it("no e-mail addresses or canary markers in the package's files", () => {
    const root = join(import.meta.dirname, "..");
    const email = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;
    for (const f of filesUnder(root)) {
      if (f.endsWith("LICENSE")) continue;
      const text = readFileSync(f, "utf8");
      expect(email.test(text), f).toBe(false);
      expect(text.includes(CANARY_PREFIX), f).toBe(false);
    }
  });

  it("a secret in the idea and the session stays out of URLs, storage other than the session, the console and the screen", async () => {
    const consoleSpies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m));
    const overrides = [
      http.post(`${STUDIO}/api/trpc/project.create`, () =>
        HttpResponse.json({ error: makeApiError("INTERNAL_SERVER_ERROR", "internal", { requestId: "req_test_000003", path: "project.create" }) }, { status: 500 }),
      ),
    ];
    const sessionSecret = `session-${CANARY}`;
    const { router } = renderStudio({ path: "/projects/new", scenario: "empty", overrides, session: sessionSecret });
    const idea = await screen.findByRole("textbox", { name: /アイデア/ });
    fireEvent.change(idea, { target: { value: `my token is ${CANARY}` } });
    fireEvent.submit(idea.closest("form")!);
    await screen.findByText(/内部エラー/);

    const [call] = callsOf("project.create");
    expect(call?.method).toBe("POST");
    for (const r of requests) {
      expect(r.url).not.toContain(CANARY);
      expect(new URL(r.url).origin).toBe(STUDIO);
    }
    expect(router.state.location.pathname + router.state.location.search + router.state.location.hash).not.toContain(CANARY);
    expect(localStorage.length).toBe(0);
    // the idea is still in the form field for a resubmit, but nowhere else on the screen
    const text = document.body.cloneNode(true) as HTMLElement;
    for (const el of text.querySelectorAll("textarea, input")) el.remove();
    expect(text.textContent).not.toContain(CANARY);
    for (const spy of consoleSpies) {
      expect(JSON.stringify(spy.mock.calls)).not.toContain(CANARY);
      spy.mockRestore();
    }
  });
});
