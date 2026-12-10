// The starter's own web app: its route table (static, docs/framework/conventions.md C1), the screens it renders
// and the i18n setup.
import { render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../../apps/web/src/app";
import i18n, { defaultLocale, detectLocale } from "../../apps/web/src/i18n/config";
import { en } from "../../apps/web/src/i18n/locales/en";
import { ja } from "../../apps/web/src/i18n/locales/ja";
import { routes } from "../../apps/web/src/routes";

function renderAt(path: string) {
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe("routes of the starter", () => {
  it("renders the welcome screen at / (E09-04), without example data", async () => {
    renderAt("/");
    expect(await screen.findByRole("heading", { name: "Welcome" })).toBeTruthy();
    expect(screen.getByText("Your app is running. Its screens and features are added here as you build it.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("edge: an unknown path renders the not-found page", async () => {
    renderAt("/missing/page");
    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeTruthy();
  });

  it("is a static table: string paths and statically imported components (C1)", () => {
    for (const route of routes) {
      expect(typeof route.path).toBe("string");
      expect(typeof route.Component).toBe("function");
    }
    // The source form (one array literal, no spread or computed path) is checked by tests/framework/starter-web.test.ts.
  });
});

describe("i18n", () => {
  it("starts in Japanese by default and switches language at run time", async () => {
    expect(defaultLocale).toBe("ja");
    await i18n.changeLanguage("ja");
    renderAt("/missing");
    expect(await screen.findByRole("heading", { name: "ページが見つかりません" })).toBeTruthy();
  });

  it("detects the first supported browser language", () => {
    expect(detectLocale(["en-US", "ja"])).toBe("en");
    expect(detectLocale(["fr-FR", "ja-JP"])).toBe("ja");
    expect(detectLocale(["fr"])).toBe("ja");
    expect(detectLocale(undefined)).toBe("ja");
  });

  it("has the same keys in every language", () => {
    const keys = (value: object, prefix = ""): string[] =>
      Object.entries(value).flatMap(([k, v]) => (typeof v === "object" && v !== null ? keys(v as object, `${prefix}${k}.`) : [`${prefix}${k}`]));
    expect(keys(ja).sort()).toEqual(keys(en).sort());
  });

  it("stores nothing in the browser (no cookie, no localStorage)", async () => {
    await i18n.changeLanguage("en");
    renderAt("/");
    expect(window.localStorage.length).toBe(0);
    expect(document.cookie).toBe("");
  });
});
