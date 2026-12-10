// Route aggregation (technical design: features/<name>/routes.tsx are collected, so later screens do not edit the
// shared route table or the entry) and the route error boundary.
import { screen } from "@testing-library/react";
import type { RouteObject } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { collectFeatureRoutes, featureRoutes, routes } from "../src/app/routes";
import { installHarness, renderStudio } from "./harness";

installHarness();

describe("routes", () => {
  it("collects every feature's routes under the shell, with a not-found route last", () => {
    expect(featureRoutes.map((r) => (r.index ? "(index)" : r.path))).toEqual(["(index)", "projects/new"]);
    const [root] = routes;
    expect(root?.path).toBe("/");
    expect(root?.children?.at(-1)?.path).toBe("*");
  });

  it("orders features by directory name and rejects a module without a routes array", () => {
    const a = { routes: [{ path: "a" }] };
    const b = { routes: [{ path: "b" }] };
    expect(collectFeatureRoutes({ "../features/b/routes.tsx": b, "../features/a/routes.tsx": a }).map((r) => r.path)).toEqual(["a", "b"]);
    expect(() => collectFeatureRoutes({ "../features/x/routes.tsx": {} as never })).toThrow(/must export "routes"/);
  });

  it("a screen that throws is caught by the error boundary and the error text is not shown", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const Boom = (): never => {
      throw new Error("secret detail /Users/someone/project");
    };
    const shell = routes[0]!;
    const withBoom: RouteObject[] = [{ path: "/", element: shell.element, errorElement: shell.errorElement, children: [{ path: "boom", element: <Boom /> }, ...(shell.children ?? [])] }];
    const { createMemoryRouter } = await import("react-router");
    const { render } = await import("@testing-library/react");
    const { StudioApp, createQueryClient } = await import("../src/app/app");
    const { createApiClient } = await import("../src/api/client");
    const { createSessionStore } = await import("../src/api/session");
    const session = createSessionStore(null);
    session.set("test-session-0123456789abcdef");
    render(
      <StudioApp
        api={createApiClient({ baseUrl: "http://127.0.0.1:4310", session: () => session.get() })}
        session={session}
        queryClient={createQueryClient({ retry: false })}
        router={createMemoryRouter(withBoom, { initialEntries: ["/boom"] })}
        mode="light"
      />,
    );
    expect(await screen.findByRole("heading", { name: "画面を表示できませんでした" })).toBeTruthy();
    expect(document.body.textContent).not.toContain("secret detail");
    expect(screen.getByRole("button", { name: "再読み込み" })).toBeTruthy();
    quiet.mockRestore();
  });

  it("the header links home", async () => {
    renderStudio({ path: "/projects/new", scenario: "empty" });
    expect((await screen.findByRole("link", { name: "KataStudio" })).getAttribute("href")).toBe("/");
  });
});
