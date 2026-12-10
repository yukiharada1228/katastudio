// The home screen (E18-01-AT01, AT02, AT04 and the test plan's normal / edge cases) against the contract's mocks.
import { MOCK_TEMPLATE_VERSION, MockBackend } from "@katastudio/control-contracts/mocks";
import { buildRequest, makeApiError } from "@katastudio/control-contracts";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { STUDIO, TEST_SESSION, callsOf, expectNoAxeViolations, installHarness, renderStudio, requests } from "./harness";

installHarness();

const MOCK_PROJECT_NAMES = ["Todo app", "Reading log"];

/** The alert region that shows `text` (the banner fills in after its first render). */
async function findAlertWith(text: string | RegExp): Promise<HTMLElement> {
  const node = await screen.findByText(text);
  const alert = node.closest<HTMLElement>("[role=alert]");
  expect(alert, "inside an alert").not.toBeNull();
  return alert!;
}

async function seedProjects(backend: MockBackend, names: readonly string[]): Promise<void> {
  for (const [i, name] of names.entries()) {
    const res = await backend.handle(buildRequest(STUDIO, "project.create", { name, idempotencyKey: `seed-key-${i}` }, TEST_SESSION));
    expect(res.status).toBe(200);
  }
}

describe("without a Studio session (local edition of AT01: there is no login)", () => {
  it("shows how to reopen Studio and the Claude Code terms, calls no API and shows no project information", async () => {
    const { container } = renderStudio({ session: null, scenario: "ready" });
    expect(await screen.findByRole("heading", { level: 1, name: "Studioをもう一度開いてください" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Claude Codeについて" })).toBeTruthy();
    expect(container.textContent).toContain("あなた自身のClaudeの契約");
    for (const name of MOCK_PROJECT_NAMES) expect(screen.queryByText(name)).toBeNull();
    expect(screen.queryByRole("list", { name: "プロジェクトの一覧" })).toBeNull();
    expect(requests).toEqual([]);
    await expectNoAxeViolations(container);
  });

  it("drops to the same screen when the server says the session is no longer valid", async () => {
    const { session } = renderStudio({ scenario: "unauthorized" });
    expect(await screen.findByRole("heading", { level: 1, name: "Studioをもう一度開いてください" })).toBeTruthy();
    expect(session.get()).toBeNull();
    for (const name of MOCK_PROJECT_NAMES) expect(screen.queryByText(name)).toBeNull();
  });
});

describe("home with a session", () => {
  it("AT02: no projects -> the empty state and the create action, and no sample project", async () => {
    const { container } = renderStudio({ scenario: "empty" });
    expect(await screen.findByRole("heading", { name: "まだプロジェクトがありません" })).toBeTruthy();
    const cta = screen.getByRole("link", { name: "新しいプロジェクトを作る" });
    expect(cta.getAttribute("href")).toBe("/projects/new");
    for (const name of MOCK_PROJECT_NAMES) expect(screen.queryByText(name)).toBeNull();
    expect(screen.queryByRole("list", { name: "プロジェクトの一覧" })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it("the create action of the empty state opens the new-project form", async () => {
    const user = userEvent.setup();
    const { router } = renderStudio({ scenario: "empty" });
    await user.click(await screen.findByRole("link", { name: "新しいプロジェクトを作る" }));
    expect(await screen.findByRole("heading", { level: 1, name: "新しいプロジェクト" })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/projects/new");
  });

  it("shows a loading state first, then the user's projects (newest first), sending the session in the header only", async () => {
    const { container } = renderStudio({ scenario: "ready" });
    expect(screen.getByText("プロジェクトを読み込んでいます").closest("[role=status]")).not.toBeNull();
    const list = await screen.findByRole("list", { name: "プロジェクトの一覧" });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((li) => within(li).getByRole("heading").textContent)).toEqual(["Todo app", "Reading log"]);
    const [call] = callsOf("project.list");
    expect(call?.method).toBe("GET");
    expect(call?.headers.get("authorization")).toBe(`Bearer ${TEST_SESSION}`);
    expect(call?.url).not.toContain(TEST_SESSION);
    await expectNoAxeViolations(container);
  });

  it("AT04: the list fails (503) -> an error and a retry action, not an empty list; retry recovers", async () => {
    let fail = true;
    const overrides = [
      http.get(`${STUDIO}/api/trpc/project.list`, () => {
        if (!fail) return undefined;
        return HttpResponse.json(
          { error: makeApiError("SERVICE_UNAVAILABLE", "unavailable", { requestId: "req_test_000001", path: "project.list", retryAfterMs: 1000 }) },
          { status: 503 },
        );
      }),
    ];
    const user = userEvent.setup();
    const { container } = renderStudio({ scenario: "ready", overrides });
    const alert = await findAlertWith(/一時的に応答できません/);
    expect(alert.textContent).toContain("プロジェクトの一覧を読み込みできませんでした");
    expect(screen.getByText("要求ID: req_test_000001")).toBeTruthy();
    expect(screen.queryByText("まだプロジェクトがありません")).toBeNull();
    expect(screen.queryByRole("list", { name: "プロジェクトの一覧" })).toBeNull();
    await expectNoAxeViolations(container);

    fail = false;
    await user.click(screen.getByRole("button", { name: "再試行" }));
    expect(await screen.findByRole("list", { name: "プロジェクトの一覧" })).toBeTruthy();
    expect(screen.queryByText(/一時的に応答できません/)).toBeNull();
  });

  it("AT04: the list fails after a create, with the empty list still cached -> an error and retry, never the empty state", async () => {
    let fail = false;
    const overrides = [
      http.get(`${STUDIO}/api/trpc/project.list`, () => {
        if (!fail) return undefined;
        return HttpResponse.json(
          { error: makeApiError("SERVICE_UNAVAILABLE", "unavailable", { requestId: "req_test_000002", path: "project.list", retryAfterMs: 1000 }) },
          { status: 503 },
        );
      }),
    ];
    const user = userEvent.setup();
    const { container } = renderStudio({ scenario: "empty", overrides });
    await user.click(await screen.findByRole("link", { name: "新しいプロジェクトを作る" }));
    await user.type(await screen.findByRole("textbox", { name: /名前/ }), "Diary");
    fail = true;
    await user.click(screen.getByRole("button", { name: "作成" }));
    expect(await screen.findByText(/プロジェクトを作成しました/)).toBeTruthy();
    const alert = await findAlertWith(/一時的に応答できません/);
    expect(alert.textContent).toContain("プロジェクトの一覧を読み込みできませんでした");
    expect(screen.getByText("要求ID: req_test_000002")).toBeTruthy();
    expect(screen.queryByText("まだプロジェクトがありません")).toBeNull();
    expect(screen.queryByRole("link", { name: "新しいプロジェクトを作る" })).toBeNull();
    expect(callsOf("project.create")).toHaveLength(1);
    await expectNoAxeViolations(container);

    fail = false;
    await user.click(screen.getByRole("button", { name: "再試行" }));
    const list = await screen.findByRole("list", { name: "プロジェクトの一覧" });
    expect(within(list).getByRole("heading", { name: "Diary" })).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(/一時的に応答できません/)).toBeNull());
  });

  it("AT04: a re-read fails while projects are shown -> the error and retry above the last list read", async () => {
    let fail = false;
    const overrides = [
      http.get(`${STUDIO}/api/trpc/project.list`, () => {
        if (!fail) return undefined;
        return HttpResponse.json(
          { error: makeApiError("SERVICE_UNAVAILABLE", "unavailable", { requestId: "req_test_000003", path: "project.list", retryAfterMs: 1000 }) },
          { status: 503 },
        );
      }),
    ];
    const user = userEvent.setup();
    const { container } = renderStudio({ scenario: "ready", overrides });
    const list = await screen.findByRole("list", { name: "プロジェクトの一覧" });
    const row = within(list).getAllByRole("listitem")[0]!;
    await user.click(within(row).getByRole("button", { name: "名前を変更" }));
    const input = within(row).getByRole("textbox", { name: "新しい名前" });
    await user.clear(input);
    await user.type(input, "Shopping list");
    fail = true; // the rename succeeds; the re-read of the list that follows it fails
    await user.click(within(row).getByRole("button", { name: "保存" }));
    const alert = await findAlertWith(/一時的に応答できません/);
    expect(alert.textContent).toContain("最新ではない可能性があります");
    expect(within(alert).getByRole("button", { name: "再試行" })).toBeTruthy();
    expect(screen.getByRole("list", { name: "プロジェクトの一覧" })).toBeTruthy();
    expect(screen.queryByText("まだプロジェクトがありません")).toBeNull();
    await expectNoAxeViolations(container);

    fail = false;
    await user.click(within(alert).getByRole("button", { name: "再試行" }));
    expect(await screen.findByRole("heading", { name: "Shopping list" })).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(/一時的に応答できません/)).toBeNull());
  });

  it("AT04: the mock's unavailable scenario and a non-contract response are errors too, never an empty list", async () => {
    renderStudio({ scenario: "unavailable" });
    await findAlertWith(/一時的に応答できません/);
    expect(screen.queryByText("まだプロジェクトがありません")).toBeNull();
  });

  it("a response that does not conform to the contract is shown as an error", async () => {
    renderStudio({ scenario: "ready", overrides: [http.get(`${STUDIO}/api/trpc/project.list`, () => HttpResponse.json({ result: { data: { items: "nope" } } }))] });
    await findAlertWith(/想定外の応答/);
    expect(screen.queryByText("まだプロジェクトがありません")).toBeNull();
  });

  it("the server cannot be reached -> a network error with retry", async () => {
    renderStudio({ scenario: "ready", overrides: [http.get(`${STUDIO}/api/trpc/project.list`, () => HttpResponse.error())] });
    await findAlertWith(/ローカルサーバに接続できません/);
    expect(screen.getByRole("button", { name: "再試行" })).toBeTruthy();
  });
});

describe("rename", () => {
  it("renames a project with project.rename and shows the new name", async () => {
    const user = userEvent.setup();
    const { container } = renderStudio({ scenario: "ready" });
    const list = await screen.findByRole("list", { name: "プロジェクトの一覧" });
    const row = within(list).getAllByRole("listitem")[0]!;
    await user.click(within(row).getByRole("button", { name: "名前を変更" }));
    const input = within(row).getByRole("textbox", { name: "新しい名前" });
    await expectNoAxeViolations(container);
    await user.clear(input);
    await user.type(input, "Shopping list");
    await user.click(within(row).getByRole("button", { name: "保存" }));
    expect(await within(list).findByRole("heading", { name: "Shopping list" })).toBeTruthy();
    const [call] = callsOf("project.rename");
    const body = (await call!.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["idempotencyKey", "name", "projectId"]);
    expect(body).toMatchObject({ projectId: "todo-app", name: "Shopping list" });
  });

  it("refuses a blank name without calling the API", async () => {
    const user = userEvent.setup();
    renderStudio({ scenario: "ready" });
    const list = await screen.findByRole("list", { name: "プロジェクトの一覧" });
    const row = within(list).getAllByRole("listitem")[0]!;
    await user.click(within(row).getByRole("button", { name: "名前を変更" }));
    const input = within(row).getByRole("textbox", { name: "新しい名前" });
    await user.clear(input);
    await user.type(input, "   ");
    await user.click(within(row).getByRole("button", { name: "保存" }));
    expect((await within(row).findAllByText("名前は1〜100文字の1行で入力してください。")).length).toBeGreaterThan(0);
    expect(callsOf("project.rename")).toEqual([]);
  });
});

describe("edge cases", () => {
  it("a 100-character name is shown whole (clipped by CSS, full text in the title and the accessible name)", async () => {
    const long = "とても長いプロジェクト名".repeat(9).slice(0, 100);
    expect(long).toHaveLength(100);
    const backend = new MockBackend({ scenario: "empty" });
    await seedProjects(backend, [long]);
    renderStudio({ backend });
    const heading = await screen.findByRole("heading", { name: long });
    expect(heading.className).toContain("truncate");
    expect(heading.getAttribute("title")).toBe(long);
  });

  it("more than 100 projects: pages of 50 with 'さらに表示' until the end", async () => {
    const backend = new MockBackend({ scenario: "empty" });
    await seedProjects(
      backend,
      Array.from({ length: 120 }, (_, i) => `Project ${String(i + 1).padStart(3, "0")}`),
    );
    const user = userEvent.setup();
    renderStudio({ backend });
    const list = await screen.findByRole("list", { name: "プロジェクトの一覧" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(50);
    await user.click(screen.getByRole("button", { name: "さらに表示" }));
    await waitFor(() => expect(within(list).getAllByRole("listitem")).toHaveLength(100));
    await user.click(screen.getByRole("button", { name: "さらに表示" }));
    await waitFor(() => expect(within(list).getAllByRole("listitem")).toHaveLength(120));
    expect(screen.queryByRole("button", { name: "さらに表示" })).toBeNull();
    const limits = callsOf("project.list").map((r) => JSON.parse(new URL(r.url).searchParams.get("input") ?? "{}") as { limit?: number });
    expect(limits.every((i) => i.limit === 50)).toBe(true);
    expect(MOCK_TEMPLATE_VERSION).toBeTruthy();
  });

  it("shows the initialization state of a project that is still being prepared", async () => {
    renderStudio({ scenario: "initializing" });
    expect(await screen.findByText(/準備中/)).toBeTruthy();
  });

  it("an unknown address shows the not-found page", async () => {
    renderStudio({ path: "/no/such/page" });
    expect(await screen.findByRole("heading", { name: "ページが見つかりません" })).toBeTruthy();
  });
});
