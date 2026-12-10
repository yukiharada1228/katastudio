// The new-project form (E18-01-AT03) and the idempotency of create (test plan: failure).
import { makeApiError } from "@katastudio/control-contracts";
import { MockBackend } from "@katastudio/control-contracts/mocks";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { createIdempotencyKeys } from "../src/api/idempotency";
import { toCreateRequest } from "../src/features/new-project/new-project-form";
import { STUDIO, callsOf, expectNoAxeViolations, installHarness, renderStudio } from "./harness";

installHarness();

async function bodiesOf(procedure: string): Promise<Record<string, unknown>[]> {
  return Promise.all(callsOf(procedure).map(async (r) => (await r.clone().json()) as Record<string, unknown>));
}

async function listedNames(): Promise<string[]> {
  const list = await screen.findByRole("list", { name: "プロジェクトの一覧" });
  return within(list)
    .getAllByRole("listitem")
    .map((li) => within(li).getByRole("heading").textContent ?? "");
}

describe("AT03: create with a name and an idea only", () => {
  it("sends project.create without any technology choice and shows the new project on the home screen", async () => {
    const user = userEvent.setup();
    const { container, router } = renderStudio({ path: "/projects/new", scenario: "empty" });
    await screen.findByRole("heading", { level: 1, name: "新しいプロジェクト" });
    await expectNoAxeViolations(container);
    // the form asks for nothing but the two optional fields
    expect(screen.getAllByRole("textbox")).toHaveLength(2);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();

    await user.type(screen.getByRole("textbox", { name: /名前/ }), "Book swap");
    await user.type(screen.getByRole("textbox", { name: /アイデア/ }), "Neighbours lend each other books.");
    await user.click(screen.getByRole("button", { name: "作成" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(await listedNames()).toEqual(["Book swap"]);
    expect(screen.getByText(/プロジェクトを作成しました/)).toBeTruthy();

    const [body] = await bodiesOf("project.create");
    expect(Object.keys(body!).sort()).toEqual(["idea", "idempotencyKey", "name"]);
    expect(body).toMatchObject({ name: "Book swap", idea: "Neighbours lend each other books." });
    expect(callsOf("project.create")[0]?.method).toBe("POST");
  });

  it("with no name: the request leaves the name out and the server's provisional name is shown", async () => {
    const user = userEvent.setup();
    renderStudio({ path: "/projects/new", scenario: "empty" });
    await user.click(await screen.findByRole("button", { name: "作成" }));
    expect(await listedNames()).toEqual(["Project 1"]);
    const [body] = await bodiesOf("project.create");
    expect(Object.keys(body!)).toEqual(["idempotencyKey"]);
  });

  it("toCreateRequest leaves out blank fields and keeps typed text as it is", () => {
    expect(toCreateRequest("", "")).toEqual({});
    expect(toCreateRequest("  ", "\n")).toEqual({});
    expect(toCreateRequest(" A ", "idea")).toEqual({ name: " A ", idea: "idea" });
  });

  it("refuses a name over 100 characters without calling the API", async () => {
    const user = userEvent.setup();
    renderStudio({ path: "/projects/new", scenario: "empty" });
    const name = await screen.findByRole("textbox", { name: /名前/ });
    fireEvent.change(name, { target: { value: "x".repeat(101) } });
    await user.click(screen.getByRole("button", { name: "作成" }));
    expect((await screen.findAllByText("名前は100文字以内の1行で入力してください。")).length).toBeGreaterThan(0);
    expect(callsOf("project.create")).toEqual([]);
  });
});

describe("idempotency of create", () => {
  it("a double submit sends the same idempotency key and creates one project", async () => {
    const backend = new MockBackend({ scenario: "empty" });
    renderStudio({ path: "/projects/new", backend });
    const name = await screen.findByRole("textbox", { name: /名前/ });
    fireEvent.change(name, { target: { value: "Twice" } });
    const form = name.closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(await listedNames()).toEqual(["Twice"]);
    const bodies = await bodiesOf("project.create");
    expect(bodies.length).toBe(2);
    expect(new Set(bodies.map((b) => b["idempotencyKey"])).size).toBe(1);
  });

  it("a resubmit after a failure reuses the key; changed content takes a new key", async () => {
    let failures = 2;
    const overrides = [
      http.post(`${STUDIO}/api/trpc/project.create`, () => {
        if (failures <= 0) return undefined;
        failures -= 1;
        return HttpResponse.json(
          { error: makeApiError("SERVICE_UNAVAILABLE", "unavailable", { requestId: "req_test_000002", path: "project.create", retryAfterMs: 1000 }) },
          { status: 503 },
        );
      }),
    ];
    const user = userEvent.setup();
    renderStudio({ path: "/projects/new", scenario: "empty", overrides });
    const name = await screen.findByRole("textbox", { name: /名前/ });
    await user.type(name, "Retry me");
    await user.click(screen.getByRole("button", { name: "作成" }));
    expect((await screen.findByText(/プロジェクトを作成できませんでした/)).closest("[role=alert]")).not.toBeNull();
    // same content again: same key
    await user.click(screen.getByRole("button", { name: "作成" }));
    await waitFor(() => expect(callsOf("project.create")).toHaveLength(2));
    // changed content: a new key, and this one goes through
    await user.type(name, "!");
    await user.click(screen.getByRole("button", { name: "作成" }));
    expect(await listedNames()).toEqual(["Retry me!"]);
    const keys = (await bodiesOf("project.create")).map((b) => b["idempotencyKey"]);
    expect(keys).toHaveLength(3);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it("createIdempotencyKeys: one key per content until reset", () => {
    let n = 0;
    const keys = createIdempotencyKeys(() => `key-${++n}-padding`);
    expect(keys.keyFor("a")).toBe("key-1-padding");
    expect(keys.keyFor("a")).toBe("key-1-padding");
    expect(keys.keyFor("b")).toBe("key-2-padding");
    keys.reset();
    expect(keys.keyFor("b")).toBe("key-3-padding");
  });
});
